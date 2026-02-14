/**
 * Chat history component — renders user messages, video thumbnails, and progress.
 */
const ChatHistory = (() => {
    const container = document.getElementById('chat-history');

    /**
     * Render the full history from state.
     */
    function render() {
        const messages = State.get('messages') || [];
        container.innerHTML = '';
        for (const msg of messages) {
            container.appendChild(createEntry(msg));
        }
        scrollToBottom();
    }

    /**
     * Append a single entry without re-rendering everything.
     */
    function appendEntry(msg) {
        container.appendChild(createEntry(msg));
        scrollToBottom();
        return container.lastElementChild;
    }

    /**
     * Create a chat entry DOM element.
     */
    function createEntry(msg) {
        const entry = document.createElement('div');
        entry.className = 'chat-entry';
        entry.dataset.timestamp = msg.timestamp || '';

        if (msg.type === 'user') {
            entry.innerHTML = `
                <div class="chat-user-msg">
                    <div class="label">You</div>
                    <div>${escapeHtml(msg.text)}</div>
                </div>
            `;
        } else if (msg.type === 'generating') {
            entry.innerHTML = `
                <div class="streaming-text" id="streaming-${msg.id || 'current'}"></div>
                <div class="chat-video-row">
                    <div class="chat-video-info">
                        <span class="status-text generating">${msg.statusText || 'Generating video prompt...'}</span>
                        <div class="progress-bar-container">
                            <div class="progress-bar" id="progress-${msg.id || 'current'}" style="width:0%"></div>
                        </div>
                    </div>
                </div>
            `;
        } else if (msg.type === 'error') {
            entry.innerHTML = `
                <div class="chat-error-row">
                    <div class="chat-error-icon">!</div>
                    <div class="chat-error-body">
                        <div class="chat-error-title">Generation failed</div>
                        <div class="chat-error-message">${escapeHtml(msg.error || 'Unknown error')}</div>
                    </div>
                    <button class="btn btn-small btn-retry">Retry</button>
                    <button class="btn btn-small btn-secondary btn-dismiss">Dismiss</button>
                </div>
            `;

            const retryBtn = entry.querySelector('.btn-retry');
            if (retryBtn) {
                retryBtn.addEventListener('click', () => {
                    entry.remove();
                    if (msg.retryText) {
                        State.set('_retryInput', msg.retryText);
                    }
                });
            }
            const dismissBtn = entry.querySelector('.btn-dismiss');
            if (dismissBtn) {
                dismissBtn.addEventListener('click', () => entry.remove());
            }
        } else if (msg.type === 'assistant') {
            const hasVideo = msg.videoPath;
            entry.innerHTML = `
                <div class="chat-video-row">
                    ${hasVideo ? `
                        <div class="chat-video-thumb" data-src="${escapeHtml(msg.videoPath)}">
                            <video src="${escapeHtml(msg.videoPath)}" muted preload="metadata"></video>
                        </div>
                    ` : ''}
                    <div class="chat-video-info">
                        <span>${hasVideo ? 'Video generated' : 'Prompt generated (no video)'}</span>
                    </div>
                    <div class="chat-video-actions">
                        ${hasVideo ? `<button class="btn btn-small btn-secondary btn-play" data-src="${escapeHtml(msg.videoPath)}">Play</button>` : ''}
                        <button class="btn btn-small btn-secondary btn-view-prompt" data-prompt="${escapeAttr(msg.videoPrompt || '')}">View Prompt</button>
                    </div>
                </div>
            `;
        }

        // Wire up event handlers
        const playBtn = entry.querySelector('.btn-play');
        if (playBtn) {
            playBtn.addEventListener('click', () => State.set('currentVideo', playBtn.dataset.src));
        }

        const thumbEl = entry.querySelector('.chat-video-thumb');
        if (thumbEl) {
            thumbEl.addEventListener('click', () => State.set('currentVideo', thumbEl.dataset.src));
        }

        const promptBtn = entry.querySelector('.btn-view-prompt');
        if (promptBtn) {
            promptBtn.addEventListener('click', () => showPromptModal(promptBtn.dataset.prompt));
        }

        return entry;
    }

    /**
     * Update the currently generating entry (streaming text + progress).
     */
    function updateGenerating(id, { streamText, statusText, progress }) {
        const streamEl = document.getElementById(`streaming-${id}`);
        if (streamEl && streamText !== undefined) {
            streamEl.textContent = streamText;
            streamEl.scrollTop = streamEl.scrollHeight;
        }
        const progressEl = document.getElementById(`progress-${id}`);
        if (progressEl && progress !== undefined) {
            progressEl.style.width = `${progress}%`;
        }
        const entry = streamEl?.closest('.chat-entry');
        if (entry && statusText) {
            const statusEl = entry.querySelector('.status-text');
            if (statusEl) statusEl.textContent = statusText;
        }
    }

    /**
     * Replace the generating entry with a final assistant entry.
     */
    function replaceGenerating(id, msg) {
        const streamEl = document.getElementById(`streaming-${id}`);
        const entry = streamEl?.closest('.chat-entry');
        if (entry) {
            const newEntry = createEntry(msg);
            entry.replaceWith(newEntry);
        }
        scrollToBottom();
    }

    /**
     * Replace the generating entry with an error state.
     */
    function showError(id, errorMessage, retryText) {
        const streamEl = document.getElementById(`streaming-${id}`);
        const entry = streamEl?.closest('.chat-entry');
        if (entry) {
            const errorEntry = createEntry({ type: 'error', error: errorMessage, retryText });
            entry.replaceWith(errorEntry);
        }
        scrollToBottom();
    }

    function scrollToBottom() {
        container.scrollTop = container.scrollHeight;
    }

    function showPromptModal(prompt) {
        const modal = document.getElementById('prompt-modal');
        const text = document.getElementById('prompt-modal-text');
        text.textContent = prompt;
        modal.style.display = 'flex';
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    function escapeAttr(str) {
        return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    // Subscribe to messages state
    State.subscribe('messages', render);

    return { render, appendEntry, updateGenerating, replaceGenerating, showError };
})();
