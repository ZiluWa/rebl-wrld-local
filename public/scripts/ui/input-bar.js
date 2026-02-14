/**
 * Input bar component — handles user text input and send action.
 */
const InputBar = (() => {
    const input = document.getElementById('user-input');
    const sendBtn = document.getElementById('btn-send');

    function getText() {
        return input.value.trim();
    }

    function clear() {
        input.value = '';
        input.style.height = 'auto';
    }

    function setEnabled(enabled) {
        input.disabled = !enabled;
        sendBtn.disabled = !enabled;
        sendBtn.textContent = enabled ? 'Go' : '...';
    }

    function onSubmit(callback) {
        sendBtn.addEventListener('click', () => {
            const text = getText();
            if (text) callback(text);
        });

        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                const text = getText();
                if (text) callback(text);
            }
        });
    }

    // Auto-resize textarea
    input.addEventListener('input', () => {
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, 120) + 'px';
    });

    return { getText, clear, setEnabled, onSubmit };
})();
