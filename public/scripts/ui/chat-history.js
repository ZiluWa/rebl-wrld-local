/**
 * Chat history component — renders user messages, video thumbnails, and progress.
 */
const ChatHistory = (() => {
    const container = document.getElementById('chat-history');

    /**
     * Get branch info for a message: its index among siblings and total count.
     */
    function getBranchInfo(msg) {
        const allMessages = State.get('allMessages') || [];
        const siblings = BranchUtils.getSiblings(allMessages, msg.id);
        if (siblings.length <= 1) return null;
        const index = siblings.findIndex(s => s.id === msg.id);
        return { index, total: siblings.length, siblings };
    }

    /**
     * Create branch navigation HTML (< 1/3 > arrows).
     */
    function createBranchNav(msg) {
        const info = getBranchInfo(msg);
        if (!info) return '';
        return `
            <span class="branch-nav" data-msg-id="${msg.id}">
                <button class="branch-arrow branch-prev" ${info.index === 0 ? 'disabled' : ''} data-sibling-id="${info.index > 0 ? info.siblings[info.index - 1].id : ''}">&lt;</button>
                <span class="branch-index">${info.index + 1}/${info.total}</span>
                <button class="branch-arrow branch-next" ${info.index === info.total - 1 ? 'disabled' : ''} data-sibling-id="${info.index < info.total - 1 ? info.siblings[info.index + 1].id : ''}">&gt;</button>
            </span>
        `;
    }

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
        if (msg.id) entry.dataset.msgId = msg.id;

        if (msg.type === 'user') {
            const branchNav = createBranchNav(msg);
            entry.innerHTML = `
                <div class="chat-user-msg">
                    <div class="chat-msg-header">
                        <div class="label">You</div>
                        ${branchNav}
                    </div>
                    <div>${escapeHtml(msg.text)}</div>
                    <div class="chat-msg-actions">
                        <button class="btn btn-small btn-secondary btn-fork" data-msg-id="${msg.id || ''}">Fork</button>
                    </div>
                </div>
            `;
        } else if (msg.type === 'generating') {
            entry.innerHTML = `
                <div class="streaming-text" id="streaming-${msg.id || 'current'}"></div>
                <details class="chat-video-prompt-details" id="gen-prompt-${msg.id || 'current'}" style="display:none">
                    <summary>Video Prompt</summary>
                    <div class="chat-video-prompt-text" id="gen-prompt-text-${msg.id || 'current'}"></div>
                </details>
                <div class="chat-video-row">
                    <div class="chat-video-info">
                        <span class="status-text generating">${msg.statusText || 'Writing story...'}</span>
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
            const hasStory = msg.story && msg.story !== msg.videoPrompt;
            const branchNav = createBranchNav(msg);
            entry.innerHTML = `
                ${hasStory ? `<div class="chat-story-text">${escapeHtml(msg.story)}</div>` : ''}
                ${msg.videoPrompt ? `<details class="chat-video-prompt-details"><summary>Video Prompt</summary><div class="chat-video-prompt-text">${escapeHtml(msg.videoPrompt)}</div></details>` : ''}
                <div class="chat-video-row">
                    ${hasVideo ? `
                        <div class="chat-video-thumb" data-src="${escapeHtml(msg.videoPath)}">
                            <video src="${escapeHtml(msg.videoPath)}" muted preload="metadata"></video>
                        </div>
                    ` : ''}
                    <div class="chat-video-info">
                        <span>${hasVideo ? 'Video generated' : 'Prompt generated (no video)'}</span>
                        ${branchNav}
                    </div>
                    <div class="chat-video-actions">
                        ${hasVideo ? `<button class="btn btn-small btn-secondary btn-play" data-src="${escapeHtml(msg.videoPath)}">Play</button>` : ''}
                        <button class="btn btn-small btn-secondary btn-regenerate" data-msg-id="${msg.id || ''}">Regen</button>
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

        // Branch navigation arrows
        entry.querySelectorAll('.branch-arrow').forEach(arrow => {
            arrow.addEventListener('click', () => {
                const siblingId = arrow.dataset.siblingId;
                if (siblingId && window.AppBranching) {
                    window.AppBranching.switchToBranch(siblingId);
                }
            });
        });

        // Fork button
        const forkBtn = entry.querySelector('.btn-fork');
        if (forkBtn) {
            forkBtn.addEventListener('click', () => {
                const msgId = forkBtn.dataset.msgId;
                if (msgId && window.AppBranching) {
                    window.AppBranching.forkFromMessage(msgId);
                }
            });
        }

        // Regen button
        const regenBtn = entry.querySelector('.btn-regenerate');
        if (regenBtn) {
            regenBtn.addEventListener('click', () => {
                const msgId = regenBtn.dataset.msgId;
                if (msgId && window.AppBranching) {
                    window.AppBranching.regenerateResponse(msgId);
                }
            });
        }

        return entry;
    }

    /**
     * Update the currently generating entry (streaming text + progress).
     */
    function updateGenerating(id, { streamText, statusText, progress, videoPromptText }) {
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
        // Show video prompt during generation
        if (videoPromptText !== undefined) {
            const promptContainer = document.getElementById(`gen-prompt-${id}`);
            const promptTextEl = document.getElementById(`gen-prompt-text-${id}`);
            if (promptContainer && promptTextEl) {
                promptTextEl.textContent = videoPromptText;
                promptContainer.style.display = '';
            }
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
