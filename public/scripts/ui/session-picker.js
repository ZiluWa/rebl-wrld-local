/**
 * Session picker — sidebar list of sessions.
 */
const SessionPicker = (() => {
    const listEl = document.getElementById('sessions-list');

    async function loadSessions() {
        const sessions = await API.listSessions();
        const currentId = State.get('sessionId');
        listEl.innerHTML = '';

        for (const session of sessions) {
            const item = document.createElement('div');
            item.className = 'session-item' + (session.id === currentId ? ' active' : '');
            item.dataset.sessionId = session.id;

            const date = new Date(session.updatedAt || session.createdAt);
            const dateStr = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
                + ' ' + date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

            const isStarred = session.starred || false;
            item.innerHTML = `
                <button class="session-star ${isStarred ? 'starred' : ''}" title="${isStarred ? 'Unstar' : 'Star'}">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="${isStarred ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
                    </svg>
                </button>
                <div class="session-info">
                    <div class="session-title">${escapeHtml(session.title || 'New Session')}</div>
                    <div class="session-date">${dateStr}</div>
                </div>
                <button class="session-rename" title="Rename">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>
                    </svg>
                </button>
                <button class="session-delete" title="Delete">&times;</button>
            `;

            const titleEl = item.querySelector('.session-title');

            item.querySelector('.session-info').addEventListener('click', async () => {
                if (session.id === State.get('sessionId')) return;
                await switchSession(session.id);
            });

            // Rename via pencil button or double-click
            function startRename(e) {
                e.stopPropagation();
                const currentTitleEl = item.querySelector('.session-title');
                if (!currentTitleEl) return;
                const input = document.createElement('input');
                input.type = 'text';
                input.className = 'session-rename-input';
                input.value = session.title || 'New Session';
                currentTitleEl.replaceWith(input);
                input.focus();
                input.select();

                let committed = false;
                async function commitRename() {
                    if (committed) return;
                    committed = true;
                    const newTitle = input.value.trim() || 'New Session';
                    await API.updateSession(session.id, { title: newTitle });
                    loadSessions();
                }

                input.addEventListener('blur', commitRename);
                input.addEventListener('keydown', (e2) => {
                    if (e2.key === 'Enter') { e2.preventDefault(); input.blur(); }
                    if (e2.key === 'Escape') { input.value = session.title || 'New Session'; input.blur(); }
                });
            }

            titleEl.addEventListener('dblclick', startRename);
            item.querySelector('.session-rename').addEventListener('click', startRename);

            item.querySelector('.session-star').addEventListener('click', async (e) => {
                e.stopPropagation();
                const newStarred = !session.starred;
                session.starred = newStarred;
                await API.updateSession(session.id, { starred: newStarred });
                loadSessions();
            });

            item.querySelector('.session-delete').addEventListener('click', async (e) => {
                e.stopPropagation();
                await API.deleteSession(session.id);
                if (session.id === State.get('sessionId')) {
                    State.set('sessionId', null);
                    State.set('messages', []);
                    State.set('allMessages', []);
                    State.set('activeLeafId', null);
                    State.set('currentVideo', null);
                }
                item.remove();
            });

            listEl.appendChild(item);
        }
    }

    async function switchSession(id) {
        // Use shared loadSession from app.js if available, otherwise do it inline
        if (window.loadSession) {
            await window.loadSession(id);
        } else {
            const session = await API.loadSession(id);
            State.set('sessionId', id);
            const rawMessages = session.messages || [];
            BranchUtils.migrateLegacy(rawMessages);
            State.set('allMessages', rawMessages);
            let leafId = session.activeLeafId || null;
            if (!leafId && rawMessages.length > 0) {
                leafId = rawMessages[rawMessages.length - 1].id;
            }
            State.set('activeLeafId', leafId);
            const path = BranchUtils.getActivePath(rawMessages, leafId);
            State.set('messages', path);
        }

        // Find last video on active path
        const path = State.get('messages') || [];
        const lastVideo = [...path].reverse().find(m => m.videoPath);
        State.set('currentVideo', lastVideo?.videoPath || null);
        highlightActive(id);
    }

    function highlightActive(id) {
        listEl.querySelectorAll('.session-item').forEach(el => {
            el.classList.toggle('active', el.dataset.sessionId === id);
        });
    }

    // Refresh sidebar when session changes
    State.subscribe('sessionId', (id) => {
        if (id) highlightActive(id);
    });

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    return { loadSessions, switchSession };
})();
