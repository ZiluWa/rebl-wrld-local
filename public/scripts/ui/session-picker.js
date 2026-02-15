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

            item.innerHTML = `
                <div class="session-info">
                    <div class="session-title">${escapeHtml(session.title || 'New Session')}</div>
                    <div class="session-date">${dateStr}</div>
                </div>
                <button class="session-delete" title="Delete">&times;</button>
            `;

            item.querySelector('.session-info').addEventListener('click', async () => {
                if (session.id === State.get('sessionId')) return;
                await switchSession(session.id);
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
