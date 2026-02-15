/**
 * Reference images — attach images for r2v video models.
 */
const ReferenceImages = (() => {
    const btnAttach = document.getElementById('btn-attach-ref');
    const fileInput = document.getElementById('file-ref-input');
    const previewContainer = document.getElementById('ref-preview');
    const previewList = document.getElementById('ref-preview-list');

    // State: array of { id, localPath, previewUrl }
    let refs = [];

    btnAttach.addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files);
        if (!files.length) return;

        for (const file of files) {
            try {
                const data = await API.uploadReference(file);
                refs.push(data);
                addThumb(data);
            } catch (err) {
                console.error('Reference upload failed:', err);
            }
        }

        fileInput.value = '';
        updateVisibility();
    });

    function addThumb(ref) {
        const div = document.createElement('div');
        div.className = 'ref-thumb';
        div.dataset.refId = ref.id;

        const img = document.createElement('img');
        img.src = ref.previewUrl;
        div.appendChild(img);

        const btn = document.createElement('button');
        btn.className = 'ref-remove';
        btn.textContent = '\u00d7';
        btn.addEventListener('click', () => {
            refs = refs.filter(r => r.id !== ref.id);
            div.remove();
            updateVisibility();
        });
        div.appendChild(btn);

        previewList.appendChild(div);
    }

    function updateVisibility() {
        previewContainer.style.display = refs.length > 0 ? 'flex' : 'none';
    }

    function getLocalPaths() {
        return refs.map(r => r.localPath);
    }

    function clear() {
        refs = [];
        previewList.innerHTML = '';
        updateVisibility();
    }

    return { getLocalPaths, clear };
})();
