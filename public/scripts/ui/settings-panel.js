/**
 * Settings panel — API keys, LLM config, video config.
 */
const SettingsPanel = (() => {
    const modal = document.getElementById('settings-modal');
    const btnOpen = document.getElementById('btn-settings');
    const btnClose = document.getElementById('btn-close-settings');
    const btnSave = document.getElementById('btn-save-settings');
    const backdrop = modal.querySelector('.modal-backdrop');

    // Open/close
    btnOpen.addEventListener('click', () => open());
    btnClose.addEventListener('click', () => close());
    backdrop.addEventListener('click', () => close());

    function open() {
        modal.style.display = 'flex';
        clearTestResults();
        loadCurrent();
    }

    function close() {
        modal.style.display = 'none';
    }

    const videoModelSelect = document.getElementById('select-video-model');
    const durationInput = document.getElementById('input-video-duration');
    const durationHint = document.getElementById('duration-hint');

    durationInput.addEventListener('input', () => {
        const val = parseInt(durationInput.value);
        if (val < 5) {
            durationHint.textContent = 'Minimum duration is 5 seconds';
            durationHint.style.display = '';
            durationHint.style.color = 'var(--warning)';
        } else if (val > 15) {
            durationHint.textContent = 'Maximum duration is 15 seconds';
            durationHint.style.display = '';
            durationHint.style.color = 'var(--warning)';
        } else {
            durationHint.style.display = 'none';
        }
    });

    async function loadCurrent() {
        try {
            const [settings, secrets] = await Promise.all([
                API.getSettings(),
                API.getSecretsMask(),
            ]);
            document.getElementById('select-llm-model').value = settings.llm?.model || 'deepseek-chat';
            document.getElementById('input-temperature').value = settings.llm?.temperature ?? 0.7;
            videoModelSelect.value = settings.video?.model || 'auto';
            document.getElementById('select-wan-region').value = settings.video?.region || 'beijing';
            document.getElementById('select-video-size').value = settings.video?.defaultSize || '1280*720';
            document.getElementById('input-video-duration').value = settings.video?.defaultDuration || 5;

            // Display saved API keys
            document.getElementById('input-deepseek-key').value = secrets.deepseekApiKey || '';
            document.getElementById('input-atlascloud-key').value = secrets.atlascloudApiKey || '';
            document.getElementById('input-dashscope-key').value = secrets.dashscopeApiKey || '';
        } catch (err) {
            console.error('Failed to load settings:', err);
        }
    }

    function clearTestResults() {
        document.querySelectorAll('.key-test-result').forEach(el => el.remove());
    }

    function showTestResult(inputId, ok, message) {
        const existing = document.getElementById(`test-${inputId}`);
        if (existing) existing.remove();

        const el = document.createElement('div');
        el.id = `test-${inputId}`;
        el.className = 'key-test-result';
        el.style.fontSize = '0.8rem';
        el.style.marginTop = '4px';
        el.style.padding = '4px 8px';
        el.style.borderRadius = '4px';

        if (ok) {
            el.textContent = 'Connected successfully';
            el.style.color = 'var(--success)';
            el.style.background = 'rgba(52, 211, 153, 0.1)';
        } else {
            el.textContent = 'Failed: ' + message;
            el.style.color = 'var(--error)';
            el.style.background = 'rgba(248, 113, 113, 0.1)';
        }

        document.getElementById(inputId).parentElement.appendChild(el);
    }

    btnSave.addEventListener('click', async () => {
        btnSave.disabled = true;
        clearTestResults();

        try {
            const secrets = {};
            const deepseekKey = document.getElementById('input-deepseek-key').value.trim();
            const atlascloudKey = document.getElementById('input-atlascloud-key').value.trim();
            const dashscopeKey = document.getElementById('input-dashscope-key').value.trim();
            if (deepseekKey) secrets.deepseekApiKey = deepseekKey;
            if (atlascloudKey) secrets.atlascloudApiKey = atlascloudKey;
            if (dashscopeKey) secrets.dashscopeApiKey = dashscopeKey;

            btnSave.textContent = 'Saving settings...';
            await API.putSettings({
                llm: {
                    model: document.getElementById('select-llm-model').value,
                    temperature: parseFloat(document.getElementById('input-temperature').value),
                },
                video: {
                    model: videoModelSelect.value,
                    region: document.getElementById('select-wan-region').value,
                    defaultSize: document.getElementById('select-video-size').value,
                    defaultDuration: Math.max(5, Math.min(15, parseInt(document.getElementById('input-video-duration').value) || 5)),
                },
            });

            if (Object.keys(secrets).length > 0) {
                await API.putSecrets(secrets);
            }

            if (Object.keys(secrets).length > 0) {
                btnSave.textContent = 'Testing API keys...';
                const results = await API.testKeys(secrets);

                let allOk = true;
                if (results.deepseekApiKey) {
                    showTestResult('input-deepseek-key', results.deepseekApiKey.ok, results.deepseekApiKey.error);
                    if (!results.deepseekApiKey.ok) allOk = false;
                }
                if (results.atlascloudApiKey) {
                    showTestResult('input-atlascloud-key', results.atlascloudApiKey.ok, results.atlascloudApiKey.error);
                    if (!results.atlascloudApiKey.ok) allOk = false;
                }
                if (results.dashscopeApiKey) {
                    showTestResult('input-dashscope-key', results.dashscopeApiKey.ok, results.dashscopeApiKey.error);
                    if (!results.dashscopeApiKey.ok) allOk = false;
                }

                if (allOk) {
                    btnSave.textContent = 'All keys verified!';
                    setTimeout(() => close(), 1500);
                } else {
                    btnSave.textContent = 'Saved (some keys failed)';
                }
            } else {
                close();
            }
        } catch (err) {
            console.error('Failed to save settings:', err);
            btnSave.textContent = 'Error saving';
        } finally {
            setTimeout(() => {
                btnSave.disabled = false;
                btnSave.textContent = 'Save';
            }, 2000);
        }
    });

    return { open, close };
})();
