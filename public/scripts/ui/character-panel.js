/**
 * Character panel — import SillyTavern cards, select active character.
 */
const CharacterPanel = (() => {
    const importBtn = document.getElementById('btn-import-char');
    const fileInput = document.getElementById('file-import-char');
    const importHint = document.querySelector('.import-hint');
    const activeCharEl = document.getElementById('active-character');
    const avatarImg = document.getElementById('active-char-avatar');
    const nameSpan = document.getElementById('active-char-name');
    const clearBtn = document.getElementById('btn-clear-char');

    importBtn.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        importBtn.disabled = true;
        importBtn.textContent = 'Importing...';

        try {
            const card = await API.importCharacter(file);
            State.set('activeCharacter', card);
            showActive(card);

            // Auto-generate the first video from the card
            State.set('_retryInput', '[Begin the story]');
        } catch (err) {
            alert('Import failed: ' + err.message);
        } finally {
            importBtn.disabled = false;
            importBtn.textContent = 'Import SillyTavern Card';
            fileInput.value = '';
        }
    });

    clearBtn.addEventListener('click', () => {
        State.set('activeCharacter', null);
        hideActive();
    });

    function showActive(card) {
        avatarImg.src = card.avatarPath;
        nameSpan.textContent = card.name;
        activeCharEl.style.display = 'flex';
        importBtn.textContent = 'Change Card';
        if (importHint) importHint.style.display = 'none';
    }

    function hideActive() {
        activeCharEl.style.display = 'none';
        avatarImg.src = '';
        nameSpan.textContent = '';
        importBtn.textContent = 'Import SillyTavern Card';
        if (importHint) importHint.style.display = '';
    }

    // Restore from state if needed
    State.subscribe('activeCharacter', (char) => {
        if (char) showActive(char);
        else hideActive();
    });

    return { showActive, hideActive };
})();
