/**
 * Simple observable state store.
 * Usage:
 *   State.set('key', value)
 *   State.get('key')
 *   State.subscribe('key', callback)
 */
const State = (() => {
    const _data = {};
    const _listeners = {};

    function get(key) {
        return _data[key];
    }

    function set(key, value) {
        _data[key] = value;
        if (_listeners[key]) {
            for (const cb of _listeners[key]) {
                try { cb(value); } catch (e) { console.error('State listener error:', e); }
            }
        }
    }

    function subscribe(key, callback) {
        if (!_listeners[key]) _listeners[key] = [];
        _listeners[key].push(callback);
        // Return unsubscribe function
        return () => {
            _listeners[key] = _listeners[key].filter(cb => cb !== callback);
        };
    }

    return { get, set, subscribe };
})();
