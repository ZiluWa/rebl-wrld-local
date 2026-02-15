/**
 * Main application orchestrator.
 */
(async () => {
    // --- State initialization ---
    State.set('messages', []);
    State.set('allMessages', []);
    State.set('activeLeafId', null);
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

    // --- Branch helpers ---

    /** Derive the active path from allMessages + activeLeafId and set messages state */
    function updateActivePath() {
        const allMessages = State.get('allMessages') || [];
        const leafId = State.get('activeLeafId');
        const path = BranchUtils.getActivePath(allMessages, leafId);
        State.set('messages', path);
    }

    /** Fork from a given message — go back to before this message so user can redo */
    function forkFromMessage(messageId) {
        const allMessages = State.get('allMessages') || [];
        const index = BranchUtils.buildIndex(allMessages);
        const msg = index.get(messageId);
        // Set leaf to the parent so the forked message (and everything after) disappears
        const parentId = msg?.parentId || null;
        State.set('activeLeafId', parentId);
        updateActivePath();
        persistActiveLeafId();

        // Update video player to last video on the new path (or clear it)
        const path = State.get('messages') || [];
        const lastVideo = [...path].reverse().find(m => m.videoPath);
        State.set('currentVideo', lastVideo?.videoPath || null);

        // Focus input
        const input = document.getElementById('user-input');
        if (input) input.focus();
    }

    /** Regenerate an assistant response — creates a sibling alternative */
    async function regenerateResponse(assistantMsgId) {
        if (State.get('generating')) return;

        const allMessages = State.get('allMessages') || [];
        const index = BranchUtils.buildIndex(allMessages);
        const assistantMsg = index.get(assistantMsgId);
        if (!assistantMsg) return;

        // Find parent user message
        const parentUserMsg = index.get(assistantMsg.parentId);
        if (!parentUserMsg) return;

        const sessionId = State.get('sessionId');
        if (!sessionId) return;

        // Set active leaf to the parent user message (truncate to before assistant)
        State.set('activeLeafId', parentUserMsg.id);
        updateActivePath();

        // Start generation with the parent user's text
        State.set('generating', true);
        InputBar.setEnabled(false);

        const genId = 'current';
        ChatHistory.appendEntry({ type: 'generating', id: genId });

        let streamedText = '';
        let videoPrompt = '';
        let storyText = '';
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

        // Build history from active path, excluding the parent user message
        // (it's sent separately as userInput to avoid duplicate messages to the LLM)
        const history = (State.get('messages') || []).filter(m => m.id !== parentUserMsg.id);

        const activeChar = State.get('activeCharacter');
        const refPaths = ReferenceImages.getLocalPaths();

        API.generate(
            { userInput: parentUserMsg.text, sessionId, history, characterId: activeChar?.id, referenceImagePaths: refPaths },
            {
                onToken(token) {
                    streamedText += token;
                    ChatHistory.updateGenerating(genId, { streamText: streamedText });
                },
                onPhase(data) {
                    if (data.phase === 'llm' && data.status === 'done') {
                        videoPrompt = data.videoPrompt || streamedText;
                        storyText = data.story || '';
                        // Show story text instead of raw JSON during video phase
                        if (storyText) {
                            ChatHistory.updateGenerating(genId, { streamText: storyText });
                        }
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
                },
                async onDone(data) {
                    stopVideoTimer();
                    const newAssistantMsg = {
                        type: 'assistant',
                        id: BranchUtils.newId(),
                        parentId: parentUserMsg.id,
                        story: data.story || storyText,
                        videoPrompt: data.videoPrompt || videoPrompt,
                        videoId: data.videoId,
                        videoPath: data.videoPath,
                        timestamp: Date.now(),
                    };

                    ChatHistory.replaceGenerating(genId, newAssistantMsg);

                    await API.appendMessage(sessionId, newAssistantMsg);

                    const msgs = State.get('allMessages') || [];
                    msgs.push(newAssistantMsg);
                    State.set('allMessages', msgs);
                    State.set('activeLeafId', newAssistantMsg.id);
                    updateActivePath();
                    persistActiveLeafId();

                    if (data.videoPath) {
                        State.set('currentVideo', data.videoPath);
                    }

                    State.set('generating', false);
                    InputBar.setEnabled(true);
                    refreshCosts();
                },
                onError(error) {
                    stopVideoTimer();
                    console.error('Regeneration error:', error);
                    ChatHistory.showError(genId, error, parentUserMsg.text);
                    State.set('generating', false);
                    InputBar.setEnabled(true);
                },
            }
        );
    }

    /** Switch to a different branch — navigate to the deepest leaf of the given message's subtree */
    function switchToBranch(messageId) {
        const allMessages = State.get('allMessages') || [];
        const leafId = BranchUtils.findLatestLeaf(allMessages, messageId);
        State.set('activeLeafId', leafId);
        updateActivePath();
        persistActiveLeafId();

        // Update currentVideo to last video on new active path
        const path = State.get('messages') || [];
        const lastVideo = [...path].reverse().find(m => m.videoPath);
        State.set('currentVideo', lastVideo?.videoPath || null);
    }

    /** Persist activeLeafId to server */
    function persistActiveLeafId() {
        const sessionId = State.get('sessionId');
        const activeLeafId = State.get('activeLeafId');
        if (sessionId) {
            API.updateSession(sessionId, { activeLeafId });
        }
    }

    // Expose branching functions globally
    window.AppBranching = { forkFromMessage, regenerateResponse, switchToBranch };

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

        // Migrate legacy messages and set up branch state
        const rawMessages = session.messages || [];
        BranchUtils.migrateLegacy(rawMessages);

        State.set('allMessages', rawMessages);

        // Determine activeLeafId: use persisted value or fallback to last message
        let leafId = session.activeLeafId || null;
        if (!leafId && rawMessages.length > 0) {
            leafId = rawMessages[rawMessages.length - 1].id;
        }
        State.set('activeLeafId', leafId);
        updateActivePath();
    }

    // Expose loadSession for session-picker
    window.loadSession = loadSession;

    // New session button
    document.getElementById('btn-new-session').addEventListener('click', async () => {
        const session = await API.createSession('New Session');
        State.set('sessionId', session.id);
        State.set('messages', []);
        State.set('allMessages', []);
        State.set('activeLeafId', null);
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

        const userMsg = {
            type: 'user',
            id: BranchUtils.newId(),
            parentId: State.get('activeLeafId'),
            text: displayText,
            timestamp: Date.now(),
        };

        // Push to allMessages and update active leaf
        const allMessages = State.get('allMessages') || [];
        allMessages.push(userMsg);
        State.set('allMessages', allMessages);
        State.set('activeLeafId', userMsg.id);
        updateActivePath();

        // Save user message to session
        await API.appendMessage(sessionId, userMsg);

        // Auto-title session from first message
        const activePath = State.get('messages') || [];
        if (activePath.length === 1) {
            const title = displayText.slice(0, 60) + (displayText.length > 60 ? '...' : '');
            API.updateSession(sessionId, { title }).then(() => SessionPicker.loadSessions());
        }

        // Add generating placeholder
        const genId = 'current';
        const genEntry = ChatHistory.appendEntry({ type: 'generating', id: genId });

        let streamedText = '';
        let videoPrompt = '';
        let storyText = '';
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

        // Send active path as history, excluding the just-added user message
        // (it's sent separately as userInput to avoid duplicate messages to the LLM)
        const history = (State.get('messages') || []).filter(m => m.id !== userMsg.id);

        // Start generation
        const gen = API.generate(
            { userInput: text, sessionId, history, characterId: activeChar?.id, referenceImagePaths: refPaths },
            {
                onToken(token) {
                    streamedText += token;
                    ChatHistory.updateGenerating(genId, { streamText: streamedText });
                },
                onPhase(data) {
                    if (data.phase === 'llm' && data.status === 'done') {
                        videoPrompt = data.videoPrompt || streamedText;
                        storyText = data.story || '';
                        // Show story text instead of raw JSON during video phase
                        if (storyText) {
                            ChatHistory.updateGenerating(genId, { streamText: storyText });
                        }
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
                        id: BranchUtils.newId(),
                        parentId: userMsg.id,
                        story: data.story || storyText,
                        videoPrompt: data.videoPrompt || videoPrompt,
                        videoId: data.videoId,
                        videoPath: data.videoPath,
                        timestamp: Date.now(),
                    };

                    // Replace generating entry with final result
                    ChatHistory.replaceGenerating(genId, assistantMsg);

                    // Save to session
                    await API.appendMessage(sessionId, assistantMsg);

                    // Update allMessages and activeLeafId
                    const msgs = State.get('allMessages') || [];
                    msgs.push(assistantMsg);
                    State.set('allMessages', msgs);
                    State.set('activeLeafId', assistantMsg.id);
                    updateActivePath();
                    persistActiveLeafId();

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
