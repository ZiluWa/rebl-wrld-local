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
        if (val < 7) {
            durationHint.textContent = 'Minimum duration is 7 seconds';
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

    // Derive LLM backend from model selection
    function getLLMBackend(model) {
        if (model.startsWith('google/') || model.startsWith('anthropic/') || model.startsWith('openai/')) {
            return 'openrouter';
        }
        return 'deepseek';
    }

    async function loadCurrent() {
        try {
            const [settings, secrets] = await Promise.all([
                API.getSettings(),
                API.getSecretsMask(),
            ]);
            document.getElementById('select-llm-model').value = settings.llm?.model || 'google/gemini-3-pro-preview';
            document.getElementById('input-temperature').value = settings.llm?.temperature ?? 0.7;
            videoModelSelect.value = settings.video?.model || 'auto';
            document.getElementById('select-wan-region').value = settings.video?.region || 'beijing';
            document.getElementById('select-video-size').value = settings.video?.defaultSize || '1280*720';
            document.getElementById('input-video-duration').value = settings.video?.defaultDuration || 5;

            // Display saved API keys
            document.getElementById('input-openrouter-key').value = secrets.openrouterApiKey || '';
            document.getElementById('input-deepseek-key').value = secrets.deepseekApiKey || '';
            document.getElementById('input-atlascloud-key').value = secrets.atlascloudApiKey || '';
            document.getElementById('input-dashscope-key-beijing').value = secrets.dashscopeApiKeyBeijing || secrets.dashscopeApiKey || '';
            document.getElementById('input-dashscope-key-virginia').value = secrets.dashscopeApiKeyVirginia || '';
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
            const openrouterKey = document.getElementById('input-openrouter-key').value.trim();
            const deepseekKey = document.getElementById('input-deepseek-key').value.trim();
            const atlascloudKey = document.getElementById('input-atlascloud-key').value.trim();
            const dashscopeKeyBeijing = document.getElementById('input-dashscope-key-beijing').value.trim();
            const dashscopeKeyVirginia = document.getElementById('input-dashscope-key-virginia').value.trim();
            if (openrouterKey) secrets.openrouterApiKey = openrouterKey;
            if (deepseekKey) secrets.deepseekApiKey = deepseekKey;
            if (atlascloudKey) secrets.atlascloudApiKey = atlascloudKey;
            if (dashscopeKeyBeijing) secrets.dashscopeApiKeyBeijing = dashscopeKeyBeijing;
            if (dashscopeKeyVirginia) secrets.dashscopeApiKeyVirginia = dashscopeKeyVirginia;

            const llmModel = document.getElementById('select-llm-model').value;
            const llmBackend = getLLMBackend(llmModel);

            btnSave.textContent = 'Saving settings...';
            await API.putSettings({
                llm: {
                    backend: llmBackend,
                    model: llmModel,
                    temperature: parseFloat(document.getElementById('input-temperature').value),
                },
                video: {
                    model: videoModelSelect.value,
                    region: document.getElementById('select-wan-region').value,
                    defaultSize: document.getElementById('select-video-size').value,
                    defaultDuration: Math.max(7, Math.min(15, parseInt(document.getElementById('input-video-duration').value) || 7)),
                },
            });

            if (Object.keys(secrets).length > 0) {
                await API.putSecrets(secrets);
            }

            if (Object.keys(secrets).length > 0) {
                btnSave.textContent = 'Testing API keys...';
                const results = await API.testKeys(secrets);

                let allOk = true;
                if (results.openrouterApiKey) {
                    showTestResult('input-openrouter-key', results.openrouterApiKey.ok, results.openrouterApiKey.error);
                    if (!results.openrouterApiKey.ok) allOk = false;
                }
                if (results.deepseekApiKey) {
                    showTestResult('input-deepseek-key', results.deepseekApiKey.ok, results.deepseekApiKey.error);
                    if (!results.deepseekApiKey.ok) allOk = false;
                }
                if (results.atlascloudApiKey) {
                    showTestResult('input-atlascloud-key', results.atlascloudApiKey.ok, results.atlascloudApiKey.error);
                    if (!results.atlascloudApiKey.ok) allOk = false;
                }
                if (results.dashscopeApiKeyBeijing) {
                    showTestResult('input-dashscope-key-beijing', results.dashscopeApiKeyBeijing.ok, results.dashscopeApiKeyBeijing.error);
                    if (!results.dashscopeApiKeyBeijing.ok) allOk = false;
                }
                if (results.dashscopeApiKeyVirginia) {
                    showTestResult('input-dashscope-key-virginia', results.dashscopeApiKeyVirginia.ok, results.dashscopeApiKeyVirginia.error);
                    if (!results.dashscopeApiKeyVirginia.ok) allOk = false;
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
