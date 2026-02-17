const fetch = require('node-fetch');
const fs = require('fs');
const { pipeline } = require('stream/promises');
const VideoAdapter = require('./video-adapter');
const { WAN_REGION_URLS, WAN_MODELS } = require('../../constants');

/**
 * Convert a size string like "1280*720" to a resolution tier like "720P".
 * i2v models use resolution tiers; the aspect ratio comes from the input image.
 */
function sizeToResolution(sizeStr) {
    if (!sizeStr) return '720P';
    const parts = sizeStr.split('*').map(Number);
    const maxDim = Math.max(...parts);
    if (maxDim >= 1080) return '1080P';
    if (maxDim >= 720) return '720P';
    return '480P';
}

const SUBMIT_TIMEOUT = 30000;  // 30s for job submission
const POLL_TIMEOUT = 15000;    // 15s for status checks
const DOWNLOAD_TIMEOUT = 300000; // 5min for video download

class WanAdapter extends VideoAdapter {
    /**
     * Resolve the DashScope API key for a given region.
     * Checks region-specific keys first, falls back to legacy dashscopeApiKey.
     */
    resolveApiKey(secrets, region) {
        const regionKeyMap = {
            beijing: 'dashscopeApiKeyBeijing',
            virginia: 'dashscopeApiKeyVirginia',
            singapore: 'dashscopeApiKeySingapore',
        };
        const regionKey = regionKeyMap[region];
        if (regionKey && secrets[regionKey]) return secrets[regionKey];
        // Legacy fallback
        return secrets.dashscopeApiKey || null;
    }

    getInfo() {
        return {
            name: 'wan',
            requiredSecrets: ['dashscopeApiKeyBeijing'],
            capabilities: {
                maxDuration: 15,
                defaultDuration: 5,
                resolutions: ['1920*1080', '1280*720', '720*1280', '960*960'],
                models: Object.keys(WAN_MODELS),
            },
        };
    }

    async testConnection(secrets, config = {}) {
        const region = config.region || 'beijing';
        const apiKey = this.resolveApiKey(secrets, region);
        if (!apiKey) {
            return { ok: false, error: 'No API key provided' };
        }
        const baseUrl = WAN_REGION_URLS[region];
        if (!baseUrl) return { ok: false, error: `Unknown region: ${region}` };

        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 10000);
            const res = await fetch(`${baseUrl}/tasks/test-connection-probe`, {
                headers: { 'Authorization': `Bearer ${apiKey}` },
                signal: controller.signal,
            });
            clearTimeout(timeout);
            if (res.status === 401 || res.status === 403) {
                return { ok: false, error: 'Invalid API key or key does not match this region' };
            }
            return { ok: true };
        } catch (err) {
            if (err.name === 'AbortError') {
                return { ok: false, error: `Connection to ${region} timed out — wrong region?` };
            }
            return { ok: false, error: err.message };
        }
    }

    async submitJob({ prompt, size, duration, config, secrets, referenceUrls }) {
        const region = config.region || 'beijing';
        const baseUrl = WAN_REGION_URLS[region];
        if (!baseUrl) throw new Error(`Unknown Wan region: ${region}`);

        const apiKey = this.resolveApiKey(secrets, region);
        if (!apiKey) throw new Error(`No DashScope API key for region: ${region}`);

        const model = config.model || 'wan2.6-t2v';
        const modelInfo = WAN_MODELS[model] || { type: 't2v', maxDuration: 15 };
        const isR2V = modelInfo.type === 'r2v';
        const isI2V = modelInfo.type === 'i2v';

        const requestedDuration = duration || config.defaultDuration || 7;
        const cappedDuration = Math.max(7, Math.min(requestedDuration, modelInfo.maxDuration));

        const body = {
            model,
            input: { prompt },
            parameters: {
                duration: cappedDuration,
            },
        };

        if (isI2V) {
            if (referenceUrls && referenceUrls.length > 0) {
                body.input.img_url = referenceUrls[0];
            }
            body.parameters.resolution = sizeToResolution(size || config.defaultSize || '1280*720');
            body.parameters.prompt_extend = config.promptExtend !== false;
        } else if (isR2V) {
            body.parameters.size = size || config.defaultSize || '1280*720';
            if (referenceUrls && referenceUrls.length > 0) {
                body.input.reference_urls = referenceUrls;
            }
            body.parameters.shot_type = 'single';
        } else {
            body.parameters.size = size || config.defaultSize || '1280*720';
            body.parameters.prompt_extend = config.promptExtend !== false;
        }

        // Check if any reference URLs use oss:// protocol
        const hasOssUrls = referenceUrls && referenceUrls.some(u => u.startsWith('oss://'));

        console.log(`[Wan] Submitting job: region=${region}, model=${model}, type=${modelInfo.type}, size=${body.parameters.size}, refs=${referenceUrls?.length || 0}, oss=${hasOssUrls}`);

        const headers = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`,
            'X-DashScope-Async': 'enable',
        };
        if (hasOssUrls) {
            headers['X-DashScope-OssResourceResolve'] = 'enable';
        }

        let res;
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), SUBMIT_TIMEOUT);
            res = await fetch(`${baseUrl}/services/aigc/video-generation/video-synthesis`, {
                method: 'POST',
                headers,
                body: JSON.stringify(body),
                signal: controller.signal,
            });
            clearTimeout(timeout);
        } catch (err) {
            if (err.name === 'AbortError') {
                throw new Error('Wan API submission timed out after 30s — check your network or API region setting');
            }
            throw new Error(`Wan API connection failed: ${err.message}`);
        }

        let data;
        try {
            data = await res.json();
        } catch {
            throw new Error(`Wan API returned invalid response (HTTP ${res.status})`);
        }

        if (!res.ok || !data.output?.task_id) {
            const errMsg = data.message || data.code || `HTTP ${res.status}`;
            throw new Error(`Wan submitJob failed: ${errMsg}`);
        }

        console.log(`[Wan] Job submitted: taskId=${data.output.task_id}`);
        return { taskId: data.output.task_id };
    }

    async getJobStatus(taskId, secrets, config = {}) {
        const region = config.region || 'beijing';
        const baseUrl = WAN_REGION_URLS[region];
        if (!baseUrl) throw new Error(`Unknown Wan region: ${region}`);

        const apiKey = this.resolveApiKey(secrets, region);

        let res;
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), POLL_TIMEOUT);
            res = await fetch(`${baseUrl}/tasks/${taskId}`, {
                headers: { 'Authorization': `Bearer ${apiKey}` },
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

        const status = data.output?.task_status || 'UNKNOWN';
        return {
            status,
            videoUrl: data.output?.video_url || null,
            error: data.output?.message || null,
            usage: data.usage || null,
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

module.exports = WanAdapter;
