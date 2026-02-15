const fetch = require('node-fetch');
const fs = require('fs');
const { pipeline } = require('stream/promises');
const VideoAdapter = require('./video-adapter');
const { KLING_API_BASE, KLING_MODELS } = require('../../constants');

const SUBMIT_TIMEOUT = 30000;
const POLL_TIMEOUT = 15000;
const DOWNLOAD_TIMEOUT = 300000;

class KlingAdapter extends VideoAdapter {
    getInfo() {
        return {
            name: 'kling',
            requiredSecrets: ['atlascloudApiKey'],
            capabilities: {
                maxDuration: 10,
                defaultDuration: 5,
                models: Object.keys(KLING_MODELS),
            },
        };
    }

    async testConnection(secrets) {
        if (!secrets.atlascloudApiKey) {
            return { ok: false, error: 'No Atlas Cloud API key provided' };
        }

        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 10000);
            // Query a fake prediction to test auth
            const res = await fetch(`${KLING_API_BASE}/model/prediction/test-connection-probe`, {
                headers: {
                    'Authorization': `Bearer ${secrets.atlascloudApiKey}`,
                },
                signal: controller.signal,
            });
            clearTimeout(timeout);
            if (res.status === 401 || res.status === 403) {
                return { ok: false, error: 'Invalid Atlas Cloud API key' };
            }
            return { ok: true };
        } catch (err) {
            if (err.name === 'AbortError') {
                return { ok: false, error: 'Connection to Atlas Cloud timed out' };
            }
            return { ok: false, error: err.message };
        }
    }

    async submitJob({ prompt, size, duration, config, secrets, referenceUrls }) {
        const modelKey = config.model || 'kling-v3-pro-i2v';
        const modelInfo = KLING_MODELS[modelKey] || KLING_MODELS['kling-v3-pro-i2v'];
        const isI2V = modelInfo.type === 'i2v';

        const requestedDuration = duration || config.defaultDuration || 5;
        // Atlas Cloud Kling only accepts duration of exactly 5 or 10
        const cappedDuration = requestedDuration >= 8 ? 10 : 5;

        const body = {
            model: modelInfo.apiModel,
            prompt,
            duration: cappedDuration,
            cfg_scale: 0.5,
            sound: true,
        };

        if (isI2V && referenceUrls && referenceUrls.length > 0) {
            body.image = referenceUrls[0];
        }

        console.log(`[Kling/AtlasCloud] Submitting job: model=${modelInfo.apiModel}, duration=${cappedDuration}, sound=true, hasImage=${!!body.image}`);

        let res;
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), SUBMIT_TIMEOUT);
            res = await fetch(`${KLING_API_BASE}/model/generateVideo`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${secrets.atlascloudApiKey}`,
                },
                body: JSON.stringify(body),
                signal: controller.signal,
            });
            clearTimeout(timeout);
        } catch (err) {
            if (err.name === 'AbortError') {
                throw new Error('Atlas Cloud API submission timed out after 30s');
            }
            throw new Error(`Atlas Cloud API connection failed: ${err.message}`);
        }

        let data;
        try {
            data = await res.json();
        } catch {
            throw new Error(`Atlas Cloud API returned invalid response (HTTP ${res.status})`);
        }

        if (!res.ok || !data.data?.id) {
            const errMsg = data.message || data.error || `HTTP ${res.status}`;
            throw new Error(`Atlas Cloud submitJob failed: ${errMsg}`);
        }

        const taskId = data.data.id;
        console.log(`[Kling/AtlasCloud] Job submitted: predictionId=${taskId}`);
        return { taskId };
    }

    async getJobStatus(taskId, secrets) {
        let res;
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), POLL_TIMEOUT);
            res = await fetch(`${KLING_API_BASE}/model/prediction/${taskId}`, {
                headers: {
                    'Authorization': `Bearer ${secrets.atlascloudApiKey}`,
                },
                signal: controller.signal,
            });
            clearTimeout(timeout);
        } catch (err) {
            if (err.name === 'AbortError') {
                return { status: 'POLL_TIMEOUT', videoUrl: null, error: 'Status check timed out' };
            }
            return { status: 'POLL_ERROR', videoUrl: null, error: err.message };
        }

        let data;
        try {
            data = await res.json();
        } catch {
            return { status: 'POLL_ERROR', videoUrl: null, error: `Invalid response (HTTP ${res.status})` };
        }

        const rawStatus = data.data?.status || 'unknown';

        // Atlas Cloud uses: completed, succeeded → success; failed → failure; anything else → processing
        if (rawStatus === 'completed' || rawStatus === 'succeeded') {
            const videoUrl = data.data?.outputs?.[0] || null;
            return {
                status: 'SUCCEEDED',
                videoUrl,
                error: null,
                usage: null,
            };
        }

        if (rawStatus === 'failed') {
            return {
                status: 'FAILED',
                videoUrl: null,
                error: data.data?.error || 'Generation failed',
                usage: null,
            };
        }

        // Still processing
        return {
            status: 'RUNNING',
            videoUrl: null,
            error: null,
            usage: null,
        };
    }

    async downloadResult(videoUrl, outputPath) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT);
        const res = await fetch(videoUrl, { signal: controller.signal });
        clearTimeout(timeout);
        if (!res.ok) throw new Error(`Failed to download video: HTTP ${res.status}`);
        await pipeline(res.body, fs.createWriteStream(outputPath));
    }
}

module.exports = KlingAdapter;
