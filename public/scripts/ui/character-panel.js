/**
 * Character panel — import SillyTavern cards, select active character.
 */
const CharacterPanel = (() => {
    const importBtn = document.getElementById('btn-import-char');
    const fileInput = document.getElementById('file-import-char');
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
            importBtn.textContent = 'Import Card';
        } catch (err) {
            alert('Import failed: ' + err.message);
            importBtn.textContent = 'Import Card';
        } finally {
            importBtn.disabled = false;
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
    }

    function hideActive() {
        activeCharEl.style.display = 'none';
        avatarImg.src = '';
        nameSpan.textContent = '';
    }

    // Restore from state if needed
    State.subscribe('activeCharacter', (char) => {
        if (char) showActive(char);
        else hideActive();
    });

    return { showActive, hideActive };
})();
