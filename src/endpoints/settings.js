const express = require('express');
const fs = require('fs');
const writeFileAtomic = require('write-file-atomic');
const { SETTINGS_PATH, SECRETS_PATH, DEFAULT_SETTINGS } = require('../constants');
const DeepSeekAdapter = require('../adapters/llm/deepseek-adapter');
const OpenRouterAdapter = require('../adapters/llm/openrouter-adapter');
const WanAdapter = require('../adapters/video/wan-adapter');
const KlingAdapter = require('../adapters/video/kling-adapter');

const router = express.Router();

// GET /api/settings — returns settings (never secrets)
router.get('/', async (req, res, next) => {
    try {
        const raw = await fs.promises.readFile(SETTINGS_PATH, 'utf-8');
        res.json(JSON.parse(raw));
    } catch (err) {
        next(err);
    }
});

// PUT /api/settings — update settings
router.put('/', async (req, res, next) => {
    try {
        const current = JSON.parse(await fs.promises.readFile(SETTINGS_PATH, 'utf-8'));
        const updated = deepMerge(current, req.body);
        await writeFileAtomic(SETTINGS_PATH, JSON.stringify(updated, null, 2));
        res.json(updated);
    } catch (err) {
        next(err);
    }
});

// PUT /api/settings/secrets — update API keys
// Only accepts writes, never returns actual key values
router.put('/secrets', async (req, res, next) => {
    try {
        let current = {};
        try {
            current = JSON.parse(await fs.promises.readFile(SECRETS_PATH, 'utf-8'));
        } catch { /* file missing, start fresh */ }
        const updated = { ...current, ...req.body };
        await writeFileAtomic(SECRETS_PATH, JSON.stringify(updated, null, 2));
        // Return which keys are set, but not their values
        const mask = {};
        for (const key of Object.keys(updated)) {
            mask[key] = updated[key] ? true : false;
        }
        res.json(mask);
    } catch (err) {
        next(err);
    }
});

// GET /api/settings/secrets — returns actual key values (local-only app, no auth needed)
router.get('/secrets', async (req, res, next) => {
    try {
        let secrets = {};
        try {
            secrets = JSON.parse(await fs.promises.readFile(SECRETS_PATH, 'utf-8'));
        } catch { /* file missing */ }
        res.json(secrets);
    } catch (err) {
        next(err);
    }
});

// POST /api/settings/test-keys — test API keys against their services
router.post('/test-keys', async (req, res, next) => {
    try {
        const secrets = req.body.secrets || {};
        const settings = JSON.parse(await fs.promises.readFile(SETTINGS_PATH, 'utf-8'));
        const results = {};

        // Test DeepSeek key
        if (secrets.deepseekApiKey) {
            const adapter = new DeepSeekAdapter();
            results.deepseekApiKey = await adapter.testConnection(secrets);
        }

        // Test DashScope keys per region
        if (secrets.dashscopeApiKeyBeijing) {
            const adapter = new WanAdapter();
            results.dashscopeApiKeyBeijing = await adapter.testConnection(
                { ...secrets, dashscopeApiKeyBeijing: secrets.dashscopeApiKeyBeijing },
                { region: 'beijing' }
            );
        }
        if (secrets.dashscopeApiKeyVirginia) {
            const adapter = new WanAdapter();
            results.dashscopeApiKeyVirginia = await adapter.testConnection(
                { ...secrets, dashscopeApiKeyVirginia: secrets.dashscopeApiKeyVirginia },
                { region: 'virginia' }
            );
        }

        // Test OpenRouter key
        if (secrets.openrouterApiKey) {
            const adapter = new OpenRouterAdapter();
            results.openrouterApiKey = await adapter.testConnection(secrets);
        }

        // Test Atlas Cloud key (for Kling models)
        if (secrets.atlascloudApiKey) {
            const adapter = new KlingAdapter();
            results.atlascloudApiKey = await adapter.testConnection(secrets);
        }

        res.json(results);
    } catch (err) {
        next(err);
    }
});

// GET /api/settings/usage — get usage stats and estimated costs
router.get('/usage', async (req, res, next) => {
    try {
        const { loadUsage, estimateCosts } = require('../services/usage-tracker');
        const usage = await loadUsage();
        const costs = estimateCosts(usage);
        res.json({ usage, costs });
    } catch (err) {
        next(err);
    }
});

function deepMerge(target, source) {
    const result = { ...target };
    for (const key of Object.keys(source)) {
        if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])
            && target[key] && typeof target[key] === 'object') {
            result[key] = deepMerge(target[key], source[key]);
        } else {
            result[key] = source[key];
        }
    }
    return result;
}

module.exports = router;
