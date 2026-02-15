/**
 * Main application orchestrator.
 */
(async () => {
    // --- State initialization ---
    State.set('messages', []);
    State.set('sessionId', null);
    State.set('generating', false);
    State.set('currentVideo', null);

    // --- Prompt modal close handler ---
    document.getElementById('btn-close-prompt').addEventListener('click', () => {
        document.getElementById('prompt-modal').style.display = 'none';
    });
    document.getElementById('prompt-modal').querySelector('.modal-backdrop').addEventListener('click', () => {
        document.getElementById('prompt-modal').style.display = 'none';
    });

    // --- Session management ---
    async function ensureSession() {
        let sessionId = State.get('sessionId');
        if (!sessionId) {
            const sessions = await API.listSessions();
            if (sessions.length > 0) {
                // Load most recent session
                sessionId = sessions[0].id;
            } else {
                // Create new session
                const session = await API.createSession('New Session');
                sessionId = session.id;
            }
            State.set('sessionId', sessionId);
            await loadSession(sessionId);
        }
        return sessionId;
    }

    async function loadSession(id) {
        const session = await API.loadSession(id);
        State.set('sessionId', id);
        State.set('messages', session.messages || []);
    }

    // New session button
    document.getElementById('btn-new-session').addEventListener('click', async () => {
        const session = await API.createSession('New Session');
        State.set('sessionId', session.id);
        State.set('messages', []);
        State.set('currentVideo', null);
        ReferenceImages.clear();
        SessionPicker.loadSessions();
    });

    // --- Generation flow ---
    InputBar.onSubmit(async (text) => {
        if (State.get('generating')) return;

        const sessionId = await ensureSession();

        // Disable input while generating
        State.set('generating', true);
        InputBar.setEnabled(false);
        InputBar.clear();

        // Add user message to chat
        const activeChar = State.get('activeCharacter');
        const displayText = (text === '[Begin the story]' && activeChar)
            ? `Started a story with ${activeChar.name}`
            : text;
        const userMsg = { type: 'user', text: displayText, timestamp: Date.now() };
        const messages = State.get('messages') || [];
        messages.push(userMsg);
        State.set('messages', [...messages]);

        // Save user message to session
        await API.appendMessage(sessionId, userMsg);

        // Auto-title session from first message
        if (messages.length === 1) {
            const title = displayText.slice(0, 60) + (displayText.length > 60 ? '...' : '');
            API.updateSession(sessionId, { title }).then(() => SessionPicker.loadSessions());
        }

        // Add generating placeholder
        const genId = 'current';
        const genEntry = ChatHistory.appendEntry({ type: 'generating', id: genId });

        let streamedText = '';
        let videoPrompt = '';
        let videoTimer = null;
        let videoStartTime = null;

        function startVideoTimer() {
            videoStartTime = Date.now();
            videoTimer = setInterval(() => {
                const elapsed = Math.round((Date.now() - videoStartTime) / 1000);
                const min = Math.floor(elapsed / 60);
                const sec = elapsed % 60;
                const timeStr = min > 0 ? `${min}m ${sec}s` : `${sec}s`;
                const current = State.get('_videoStatus') || 'PENDING';
                ChatHistory.updateGenerating(genId, {
                    statusText: `Video ${current}... ${timeStr} elapsed (typically 1-3 min)`,
                });
            }, 1000);
        }

        function stopVideoTimer() {
            if (videoTimer) { clearInterval(videoTimer); videoTimer = null; }
        }

        // Collect reference image paths (from attach button)
        const refPaths = ReferenceImages.getLocalPaths();

        // Start generation
        const gen = API.generate(
            { userInput: text, sessionId, history: messages, characterId: activeChar?.id, referenceImagePaths: refPaths },
            {
                onToken(token) {
                    streamedText += token;
                    ChatHistory.updateGenerating(genId, { streamText: streamedText });
                },
                onPhase(data) {
                    if (data.phase === 'llm' && data.status === 'done') {
                        videoPrompt = data.videoPrompt || streamedText;
                        State.set('_videoStatus', 'SUBMITTING');
                        startVideoTimer();
                        ChatHistory.updateGenerating(genId, {
                            statusText: 'Submitting to video model... (typically takes 1-3 min total)',
                            progress: 10,
                        });
                    }
                    if (data.phase === 'video' && data.status === 'uploading_reference') {
                        ChatHistory.updateGenerating(genId, {
                            statusText: 'Uploading character reference image...',
                            progress: 8,
                        });
                    }
                    if (data.phase === 'video' && data.status === 'submitted') {
                        State.set('_videoStatus', 'PENDING');
                    }
                    if (data.phase === 'video' && data.status === 'downloading') {
                        stopVideoTimer();
                        ChatHistory.updateGenerating(genId, {
                            statusText: 'Downloading video...',
                            progress: 90,
                        });
                    }
                },
                onVideoProgress(data) {
                    State.set('_videoStatus', data.status);
                    const statusMap = { PENDING: 30, RUNNING: 60 };
                    const progress = statusMap[data.status] || 50;
                },
                async onDone(data) {
                    stopVideoTimer();
                    const assistantMsg = {
                        type: 'assistant',
                        videoPrompt: data.videoPrompt || videoPrompt,
                        videoId: data.videoId,
                        videoPath: data.videoPath,
                        timestamp: Date.now(),
                    };

                    // Replace generating entry with final result
                    ChatHistory.replaceGenerating(genId, assistantMsg);

                    // Save to session
                    await API.appendMessage(sessionId, assistantMsg);

                    // Update messages state
                    const msgs = State.get('messages') || [];
                    msgs.push(assistantMsg);
                    State.set('messages', msgs);

                    // Auto-play video if available
                    if (data.videoPath) {
                        State.set('currentVideo', data.videoPath);
                    }

                    State.set('generating', false);
                    InputBar.setEnabled(true);
                    refreshCosts();
                },
                onError(error) {
                    stopVideoTimer();
                    console.error('Generation error:', error);
                    ChatHistory.showError(genId, error, text);
                    State.set('generating', false);
                    InputBar.setEnabled(true);
                },
            }
        );
    });

    // Listen for retry
    State.subscribe('_retryInput', (retryText) => {
        if (retryText && !State.get('generating')) {
            State.set('_retryInput', null);
            document.getElementById('user-input').value = retryText;
            document.getElementById('btn-send').click();
        }
    });

    // --- Cost display ---
    const costEl = document.getElementById('cost-display');
    async function refreshCosts() {
        try {
            const { costs, usage } = await API.getUsage();
            if (costs.total > 0) {
                costEl.textContent = `$${costs.total.toFixed(3)}`;
                costEl.title = `LLM: ${usage.llm.calls} calls, ${usage.llm.inputTokens + usage.llm.outputTokens} tokens ($${costs.llm.toFixed(3)})\nVideo: ${usage.video.calls} clips, ${usage.video.totalSeconds}s ($${costs.video.toFixed(3)})`;
            } else {
                costEl.textContent = '$0.00';
            }
        } catch { /* ignore */ }
    }
    refreshCosts();

    // --- Boot ---
    await ensureSession();
    SessionPicker.loadSessions();
})();
