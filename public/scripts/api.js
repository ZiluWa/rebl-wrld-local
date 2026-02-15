/**
 * API client — fetch wrappers and SSE consumer.
 */
const API = (() => {
    const BASE = '';

    async function getSettings() {
        const res = await fetch(`${BASE}/api/settings`);
        return res.json();
    }

    async function putSettings(settings) {
        const res = await fetch(`${BASE}/api/settings`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(settings),
        });
        return res.json();
    }

    async function getSecretsMask() {
        const res = await fetch(`${BASE}/api/settings/secrets`);
        return res.json();
    }

    async function testKeys(secrets) {
        const res = await fetch(`${BASE}/api/settings/test-keys`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ secrets }),
        });
        return res.json();
    }

    async function putSecrets(secrets) {
        const res = await fetch(`${BASE}/api/settings/secrets`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(secrets),
        });
        return res.json();
    }

    async function getUsage() {
        const res = await fetch(`${BASE}/api/settings/usage`);
        return res.json();
    }

    async function listSessions() {
        const res = await fetch(`${BASE}/api/sessions`);
        return res.json();
    }

    async function createSession(title) {
        const res = await fetch(`${BASE}/api/sessions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title }),
        });
        return res.json();
    }

    async function loadSession(id) {
        const res = await fetch(`${BASE}/api/sessions/${id}`);
        return res.json();
    }

    async function appendMessage(sessionId, message) {
        const res = await fetch(`${BASE}/api/sessions/${sessionId}/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(message),
        });
        return res.json();
    }

    async function updateSession(id, data) {
        const res = await fetch(`${BASE}/api/sessions/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        return res.json();
    }

    async function deleteSession(id) {
        const res = await fetch(`${BASE}/api/sessions/${id}`, { method: 'DELETE' });
        return res.json();
    }

    /**
     * Start a generation request. Returns an object to control the SSE stream.
     * @param {object} params - { userInput, sessionId, history }
     * @param {object} callbacks - { onToken, onPhase, onVideoProgress, onDone, onError }
     * @returns {{ abort: function }}
     */
    function generate(params, callbacks) {
        const controller = new AbortController();

        (async () => {
            try {
                const res = await fetch(`${BASE}/api/generate`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(params),
                    signal: controller.signal,
                });

                if (!res.ok) {
                    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
                    callbacks.onError?.(err.error || 'Generation failed');
                    return;
                }

                const reader = res.body.getReader();
                const decoder = new TextDecoder();
                let buffer = '';

                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;

                    buffer += decoder.decode(value, { stream: true });
                    const lines = buffer.split('\n');
                    buffer = lines.pop();

                    let currentEvent = null;
                    for (const line of lines) {
                        if (line.startsWith('event: ')) {
                            currentEvent = line.slice(7).trim();
                        } else if (line.startsWith('data: ') && currentEvent) {
                            try {
                                const data = JSON.parse(line.slice(6));
                                switch (currentEvent) {
                                    case 'token':
                                        callbacks.onToken?.(data.token);
                                        break;
                                    case 'phase':
                                        callbacks.onPhase?.(data);
                                        break;
                                    case 'video_progress':
                                        callbacks.onVideoProgress?.(data);
                                        break;
                                    case 'done':
                                    case 'complete':
                                        callbacks.onDone?.(data);
                                        break;
                                    case 'error':
                                        callbacks.onError?.(data.error);
                                        break;
                                }
                            } catch { /* skip malformed */ }
                            currentEvent = null;
                        }
                    }
                }
            } catch (err) {
                if (err.name !== 'AbortError') {
                    callbacks.onError?.(err.message);
                }
            }
        })();

        return { abort: () => controller.abort() };
    }

    async function uploadReference(file) {
        const form = new FormData();
        form.append('image', file);
        const res = await fetch(`${BASE}/api/references/upload`, { method: 'POST', body: form });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || `Upload failed (HTTP ${res.status})`);
        }
        return res.json();
    }

    async function importCharacter(file) {
        const form = new FormData();
        form.append('card', file);
        const res = await fetch(`${BASE}/api/characters/import`, { method: 'POST', body: form });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.error || `Import failed (HTTP ${res.status})`);
        }
        return res.json();
    }

    async function listCharacters() {
        const res = await fetch(`${BASE}/api/characters`);
        return res.json();
    }

    async function getCharacter(id) {
        const res = await fetch(`${BASE}/api/characters/${id}`);
        return res.json();
    }

    async function deleteCharacter(id) {
        const res = await fetch(`${BASE}/api/characters/${id}`, { method: 'DELETE' });
        return res.json();
    }

    return {
        getSettings, putSettings, getSecretsMask, putSecrets, testKeys, getUsage,
        listSessions, createSession, loadSession, appendMessage, updateSession, deleteSession,
        generate,
        uploadReference,
        importCharacter, listCharacters, getCharacter, deleteCharacter,
    };
})();
