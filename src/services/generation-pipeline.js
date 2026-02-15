const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { buildPrompt } = require('./prompt-builder');
const { uploadToPublicUrl } = require('./image-uploader');
const DeepSeekAdapter = require('../adapters/llm/deepseek-adapter');
const WanAdapter = require('../adapters/video/wan-adapter');
const { SETTINGS_PATH, SECRETS_PATH, VIDEOS_DIR, WAN_MODELS } = require('../constants');
const { recordLLMUsage, recordVideoUsage } = require('./usage-tracker');

const llmAdapters = { deepseek: new DeepSeekAdapter() };
const videoAdapters = { wan: new WanAdapter() };

/**
 * Load current settings and secrets from disk.
 */
async function loadConfig() {
    const settings = JSON.parse(await fs.promises.readFile(SETTINGS_PATH, 'utf-8'));
    const secrets = JSON.parse(await fs.promises.readFile(SECRETS_PATH, 'utf-8'));
    return { settings, secrets };
}

/**
 * Run the full generation pipeline: LLM → Video.
 * Sends SSE events to the response as things happen.
 *
 * @param {object} params
 * @param {string} params.userInput
 * @param {Array} params.history - Previous session messages
 * @param {object} [params.character] - Optional active character card data
 * @param {object} res - Express response (for SSE)
 * @returns {Promise<{ videoPrompt: string, videoId?: string, videoPath?: string }>}
 */
async function runPipeline({ userInput, history, character, referenceImagePaths, res }) {
    const { settings, secrets } = await loadConfig();

    // Determine video model type
    const videoModel = settings.video.model || 'wan2.6-t2v';
    const modelInfo = WAN_MODELS[videoModel] || { type: 't2v' };
    const isR2V = modelInfo.type === 'r2v';

    // Phase 1: LLM generates video prompt
    sendSSE(res, 'phase', { phase: 'llm', status: 'started' });

    const llm = llmAdapters[settings.llm.backend];
    if (!llm) throw new Error(`Unknown LLM backend: ${settings.llm.backend}`);

    const { systemPrompt, messages } = buildPrompt(history, userInput, character, { isR2V });

    const llmResult = await llm.generate({
        messages,
        systemPrompt,
        config: settings.llm,
        secrets,
        onToken: (token) => sendSSE(res, 'token', { token }),
    });

    const videoPrompt = llmResult.text.trim();
    sendSSE(res, 'phase', { phase: 'llm', status: 'done', videoPrompt });

    // Record LLM usage
    if (llmResult.usage) {
        recordLLMUsage(llmResult.usage.inputTokens, llmResult.usage.outputTokens).catch(() => {});
    }

    // Phase 2: Video generation
    const videoBackend = settings.video.backend;
    const videoAdapter = videoAdapters[videoBackend];
    if (!videoAdapter) {
        // No video backend configured — return just the prompt
        sendSSE(res, 'done', { videoPrompt, videoId: null, videoPath: null });
        return { videoPrompt, videoId: null, videoPath: null };
    }

    sendSSE(res, 'phase', { phase: 'video', status: 'submitting' });

    // Collect all reference images (character avatar + user-uploaded images)
    let referenceUrls = null;
    const allRefPaths = [];
    if (character?.avatarLocalPath) allRefPaths.push(character.avatarLocalPath);
    if (referenceImagePaths?.length) allRefPaths.push(...referenceImagePaths);

    if (isR2V && allRefPaths.length > 0) {
        try {
            sendSSE(res, 'phase', { phase: 'video', status: 'uploading_reference' });
            referenceUrls = [];
            for (const refPath of allRefPaths) {
                const publicUrl = await uploadToPublicUrl(refPath);
                referenceUrls.push(publicUrl);
            }
        } catch (err) {
            throw new Error(`Failed to upload reference image: ${err.message}`);
        }
    }

    const { taskId } = await videoAdapter.submitJob({
        prompt: videoPrompt,
        config: settings.video,
        secrets,
        referenceUrls,
    });

    const videoStartTime = Date.now();
    sendSSE(res, 'phase', { phase: 'video', status: 'submitted', taskId });

    // Poll for completion
    const videoId = uuidv4();
    const videoPath = path.join(VIDEOS_DIR, `${videoId}.mp4`);
    let attempts = 0;
    const maxAttempts = 40; // 40 * 15s = 10 minutes max
    const pollInterval = 15000;

    while (attempts < maxAttempts) {
        await sleep(pollInterval);
        attempts++;

        const elapsedSec = Math.round((Date.now() - videoStartTime) / 1000);
        const jobStatus = await videoAdapter.getJobStatus(taskId, secrets, settings.video);
        sendSSE(res, 'video_progress', { status: jobStatus.status, attempt: attempts, elapsedSec });

        if (jobStatus.status === 'SUCCEEDED') {
            sendSSE(res, 'phase', { phase: 'video', status: 'downloading' });
            await videoAdapter.downloadResult(jobStatus.videoUrl, videoPath);

            // Record video usage
            const videoDuration = jobStatus.usage?.duration || jobStatus.usage?.output_video_duration || settings.video.defaultDuration || 5;
            recordVideoUsage(videoDuration, settings.video.defaultSize).catch(() => {});

            const relPath = `/api/videos/${videoId}.mp4`;
            sendSSE(res, 'done', { videoPrompt, videoId, videoPath: relPath });
            return { videoPrompt, videoId, videoPath: relPath };
        }

        if (jobStatus.status === 'FAILED') {
            throw new Error(`Video generation failed: ${jobStatus.error || 'Unknown error'}`);
        }

        if (jobStatus.status === 'CANCELED' || jobStatus.status === 'UNKNOWN') {
            throw new Error(`Video generation ${jobStatus.status.toLowerCase()}`);
        }
    }

    throw new Error('Video generation timed out');
}

function sendSSE(res, event, data) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Abort any in-progress LLM generation.
 */
function abortGeneration(backend = 'deepseek') {
    const llm = llmAdapters[backend];
    if (llm) llm.abort();
}

module.exports = { runPipeline, abortGeneration, sendSSE };
