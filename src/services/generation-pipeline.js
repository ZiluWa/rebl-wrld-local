const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { buildPrompt } = require('./prompt-builder');
const { uploadToPublicUrl } = require('./image-uploader');
const { extractLastFrame, findLastFrame } = require('./frame-extractor');
const DeepSeekAdapter = require('../adapters/llm/deepseek-adapter');
const OpenRouterAdapter = require('../adapters/llm/openrouter-adapter');
const WanAdapter = require('../adapters/video/wan-adapter');
const KlingAdapter = require('../adapters/video/kling-adapter');
const { SETTINGS_PATH, SECRETS_PATH, VIDEOS_DIR, WAN_MODELS, KLING_MODELS } = require('../constants');
const { recordLLMUsage, recordVideoUsage } = require('./usage-tracker');

const llmAdapters = { deepseek: new DeepSeekAdapter(), openrouter: new OpenRouterAdapter() };
const videoAdapters = { wan: new WanAdapter(), kling: new KlingAdapter() };

// Default models per backend
const DEFAULT_MODELS = {
    wan: { t2v: 'wan2.6-t2v', r2v: 'wan2.6-r2v', i2v: 'wan2.6-i2v' },
    kling: { t2v: 'wan2.6-t2v', r2v: 'wan2.6-r2v', i2v: 'kling-v3-pro-i2v' },
};

/**
 * Get the model registry for a given model key.
 * Looks in both registries since kling auto mode uses wan models for t2v.
 */
function lookupModel(modelKey) {
    if (KLING_MODELS[modelKey]) return { modelInfo: KLING_MODELS[modelKey], effectiveBackend: 'kling' };
    if (WAN_MODELS[modelKey]) return { modelInfo: WAN_MODELS[modelKey], effectiveBackend: 'wan' };
    return { modelInfo: { type: 't2v' }, effectiveBackend: 'wan' };
}

/**
 * Check if the required API key exists for a given backend.
 */
function checkBackendKey(backend, secrets) {
    if (backend === 'kling') {
        if (secrets.atlascloudApiKey) return { ok: true };
        return { ok: false, error: 'Atlas Cloud API key is missing (needed for Kling video)' };
    }
    if (backend === 'wan') {
        // Accept any DashScope key (region-specific or legacy)
        if (secrets.dashscopeApiKeyBeijing || secrets.dashscopeApiKeyVirginia || secrets.dashscopeApiKeySingapore || secrets.dashscopeApiKey) return { ok: true };
        return { ok: false, error: 'DashScope API key is missing (needed for Wan video)' };
    }
    return { ok: false, error: `Unknown video backend: ${backend}` };
}

/**
 * Load current settings and secrets from disk.
 */
async function loadConfig() {
    const settings = JSON.parse(await fs.promises.readFile(SETTINGS_PATH, 'utf-8'));
    const secrets = JSON.parse(await fs.promises.readFile(SECRETS_PATH, 'utf-8'));
    return { settings, secrets };
}

/**
 * Find the last video's last-frame image from session history.
 * Searches history in reverse for the most recent assistant message with a video.
 */
async function findPreviousFrame(history) {
    for (let i = history.length - 1; i >= 0; i--) {
        const msg = history[i];
        if (msg.type === 'assistant' && msg.videoPath) {
            const framePath = await findLastFrame(msg.videoPath, VIDEOS_DIR);
            if (framePath) return framePath;
        }
    }
    return null;
}

/**
 * Resolve which video model + reference image to actually use.
 *
 * Returns { model, modelInfo, imagePath, refPaths, effectiveBackend }.
 * effectiveBackend may differ from the configured backend — e.g. when
 * kling is selected, the first video (t2v) falls back to Wan, while
 * subsequent videos (i2v with last frame) use Kling via Atlas Cloud.
 *
 * Default behavior ("auto"):
 *   - If there's a previous video with an extracted last frame → i2v (continuity)
 *   - Else if character/reference images are available → r2v or i2v
 *   - Else → t2v (always Wan for kling backend)
 *
 * Explicit model selection:
 *   - Uses the selected model, falling back to t2v if it needs images and none exist
 */
async function resolveVideoModel(configModel, history, characterRefPaths, backend) {
    const isAuto = !configModel || configModel === 'auto';
    const defaults = DEFAULT_MODELS[backend] || DEFAULT_MODELS.wan;

    if (isAuto) {
        // Check for previous video's last frame (default: continue with i2v)
        const prevFrame = await findPreviousFrame(history);
        if (prevFrame) {
            const i2vModel = defaults.i2v;
            const { modelInfo, effectiveBackend } = lookupModel(i2vModel);
            console.log(`[Pipeline] Auto mode: found previous frame, using ${i2vModel} (${effectiveBackend})`);
            return {
                model: i2vModel,
                modelInfo,
                imagePath: prevFrame,
                refPaths: [],
                effectiveBackend,
            };
        }

        // No previous video — check for character/reference images
        if (characterRefPaths.length > 0) {
            const refModel = defaults.r2v || defaults.i2v;
            const { modelInfo, effectiveBackend } = lookupModel(refModel);
            console.log(`[Pipeline] Auto mode: no previous video, using ${refModel} (${effectiveBackend}) with reference images`);
            return {
                model: refModel,
                modelInfo,
                imagePath: null,
                refPaths: characterRefPaths,
                effectiveBackend,
            };
        }

        // Nothing available — plain text-to-video
        const t2vModel = defaults.t2v;
        const { modelInfo, effectiveBackend } = lookupModel(t2vModel);
        console.log(`[Pipeline] Auto mode: no previous video or refs, using ${t2vModel} (${effectiveBackend})`);
        return {
            model: t2vModel,
            modelInfo,
            imagePath: null,
            refPaths: [],
            effectiveBackend,
        };
    }

    // Explicit model selected
    const { modelInfo, effectiveBackend } = lookupModel(configModel);
    const needsImage = modelInfo.type === 'r2v' || modelInfo.type === 'i2v';

    if (needsImage && characterRefPaths.length === 0) {
        // For i2v, check if there's a previous video frame we can use
        if (modelInfo.type === 'i2v') {
            const prevFrame = await findPreviousFrame(history);
            if (prevFrame) {
                return { model: configModel, modelInfo, imagePath: prevFrame, refPaths: [], effectiveBackend };
            }
        }
        // No images available — fall back to t2v
        const fallback = defaults.t2v;
        const fallbackLookup = lookupModel(fallback);
        console.log(`[Pipeline] ${configModel} needs images but none available — falling back to ${fallback}`);
        return {
            model: fallback,
            modelInfo: fallbackLookup.modelInfo,
            imagePath: null,
            refPaths: [],
            effectiveBackend: fallbackLookup.effectiveBackend,
        };
    }

    return {
        model: configModel,
        modelInfo,
        imagePath: null,
        refPaths: characterRefPaths,
        effectiveBackend,
    };
}

/**
 * Run the full generation pipeline: LLM → Video.
 * Sends SSE events to the response as things happen.
 */
async function runPipeline({ userInput, history, character, referenceImagePaths, res }) {
    const { settings, secrets } = await loadConfig();

    // Collect character + user-uploaded reference image paths
    const allRefPaths = [];
    if (character?.avatarLocalPath) allRefPaths.push(character.avatarLocalPath);
    if (referenceImagePaths?.length) allRefPaths.push(...referenceImagePaths);

    const videoBackend = settings.video.backend;

    // Resolve which model to use (auto-selects i2v for continuity when possible)
    const resolved = await resolveVideoModel(
        settings.video.model,
        history,
        allRefPaths,
        videoBackend,
    );

    let videoModel = resolved.model;
    let modelInfo = resolved.modelInfo;
    let effectiveBackend = resolved.effectiveBackend;

    // Check if the required API key is available; fall back if not
    const keyCheck = checkBackendKey(effectiveBackend, secrets);
    if (!keyCheck.ok) {
        const fallbackBackend = effectiveBackend === 'kling' ? 'wan' : 'kling';
        const fallbackCheck = checkBackendKey(fallbackBackend, secrets);
        if (fallbackCheck.ok) {
            // Re-resolve with the fallback backend
            console.log(`[Pipeline] ${keyCheck.error} — falling back to ${fallbackBackend}`);
            const fallbackResolved = await resolveVideoModel(
                settings.video.model, history, allRefPaths, fallbackBackend,
            );
            videoModel = fallbackResolved.model;
            modelInfo = fallbackResolved.modelInfo;
            effectiveBackend = fallbackResolved.effectiveBackend;
            resolved.imagePath = fallbackResolved.imagePath;
            resolved.refPaths = fallbackResolved.refPaths;
        } else {
            throw new Error(`${keyCheck.error}. Add your API key in Settings.`);
        }
    }

    const isR2V = modelInfo.type === 'r2v';
    const isI2V = modelInfo.type === 'i2v';

    // Phase 1: LLM generates video prompt
    sendSSE(res, 'phase', { phase: 'llm', status: 'started' });

    const llm = llmAdapters[settings.llm.backend];
    if (!llm) throw new Error(`Unknown LLM backend: ${settings.llm.backend}`);

    const { systemPrompt, messages } = buildPrompt(history, userInput, character, { isR2V, isI2V });

    // Find last frame to pass to multimodal LLMs (e.g. Gemini via OpenRouter)
    const lastFramePath = resolved.imagePath || await findPreviousFrame(history);

    const llmResult = await llm.generate({
        messages,
        systemPrompt,
        config: settings.llm,
        secrets,
        onToken: (token) => sendSSE(res, 'token', { token }),
        lastFramePath,
    });

    // Parse JSON response — LLM outputs {"story": "...", "videoPrompt": "..."}
    const rawText = llmResult.text.trim();
    console.log(`[Pipeline] LLM response (${rawText.length} chars):`, rawText.slice(0, 500));
    let story = '';
    let videoPrompt = '';

    try {
        // Try to extract JSON even if there's extra text around it
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            story = (parsed.story || '').trim();
            videoPrompt = (parsed.videoPrompt || '').trim();
        }
    } catch {
        // JSON parse failed — fall back to using raw text as video prompt
        console.warn('[Pipeline] Failed to parse LLM JSON response, using raw text');
    }

    // Fallback: if parsing failed or fields are empty, use raw text
    if (!videoPrompt) videoPrompt = rawText;
    if (!story) story = videoPrompt;

    sendSSE(res, 'phase', { phase: 'llm', status: 'done', videoPrompt, story });

    // Record LLM usage
    if (llmResult.usage) {
        recordLLMUsage(llmResult.usage.inputTokens, llmResult.usage.outputTokens).catch(() => {});
    }

    // Phase 2: Video generation (use effectiveBackend — may differ from configured backend)
    const videoAdapter = videoAdapters[effectiveBackend];
    if (!videoAdapter) {
        sendSSE(res, 'done', { videoPrompt, story, videoId: null, videoPath: null });
        return { videoPrompt, story, videoId: null, videoPath: null };
    }

    sendSSE(res, 'phase', { phase: 'video', status: 'submitting' });

    // Upload images if needed
    let referenceUrls = null;
    const effectiveConfig = { ...settings.video, model: videoModel };

    // Resolve the DashScope API key for uploads (use the wan adapter's resolver)
    const wanAdapter = videoAdapters.wan;
    const uploadRegion = effectiveConfig.region || 'beijing';
    const uploadApiKey = wanAdapter.resolveApiKey ? wanAdapter.resolveApiKey(secrets, uploadRegion) : null;
    const uploadOpts = { apiKey: uploadApiKey, region: uploadRegion };

    if (isI2V && resolved.imagePath) {
        // i2v: upload the single image (last frame from previous video or user ref)
        try {
            sendSSE(res, 'phase', { phase: 'video', status: 'uploading_reference' });
            const publicUrl = await uploadToPublicUrl(resolved.imagePath, uploadOpts);
            referenceUrls = [publicUrl];
        } catch (err) {
            throw new Error(`Failed to upload image for i2v: ${err.message}`);
        }
    } else if (isR2V && resolved.refPaths.length > 0) {
        // r2v: upload all reference images
        try {
            sendSSE(res, 'phase', { phase: 'video', status: 'uploading_reference' });
            referenceUrls = [];
            for (const refPath of resolved.refPaths) {
                const publicUrl = await uploadToPublicUrl(refPath, uploadOpts);
                referenceUrls.push(publicUrl);
            }
        } catch (err) {
            throw new Error(`Failed to upload reference image: ${err.message}`);
        }
    } else if (isI2V && allRefPaths.length > 0) {
        // i2v explicitly selected with user-provided refs (no previous frame)
        try {
            sendSSE(res, 'phase', { phase: 'video', status: 'uploading_reference' });
            const publicUrl = await uploadToPublicUrl(allRefPaths[0], uploadOpts);
            referenceUrls = [publicUrl];
        } catch (err) {
            throw new Error(`Failed to upload image for i2v: ${err.message}`);
        }
    }

    const { taskId } = await videoAdapter.submitJob({
        prompt: videoPrompt,
        config: effectiveConfig,
        secrets,
        referenceUrls,
    });

    const videoStartTime = Date.now();
    sendSSE(res, 'phase', { phase: 'video', status: 'submitted', taskId });

    // Poll for completion (Atlas Cloud is faster to poll, Wan needs more time)
    const videoId = uuidv4();
    const videoPath = path.join(VIDEOS_DIR, `${videoId}.mp4`);
    let attempts = 0;
    const pollInterval = effectiveBackend === 'kling' ? 5000 : 15000;
    const maxAttempts = effectiveBackend === 'kling' ? 120 : 40;

    while (attempts < maxAttempts) {
        await sleep(pollInterval);
        attempts++;

        const elapsedSec = Math.round((Date.now() - videoStartTime) / 1000);
        const jobStatus = await videoAdapter.getJobStatus(taskId, secrets, effectiveConfig);
        sendSSE(res, 'video_progress', { status: jobStatus.status, attempt: attempts, elapsedSec });

        if (jobStatus.status === 'SUCCEEDED') {
            sendSSE(res, 'phase', { phase: 'video', status: 'downloading' });
            await videoAdapter.downloadResult(jobStatus.videoUrl, videoPath);

            // Extract last frame for i2v continuity in the next generation
            extractLastFrame(videoPath).catch(() => {});

            // Record video usage
            const videoDuration = jobStatus.usage?.duration || jobStatus.usage?.output_video_duration || settings.video.defaultDuration || 5;
            recordVideoUsage(videoDuration, settings.video.defaultSize).catch(() => {});

            const relPath = `/api/videos/${videoId}.mp4`;
            sendSSE(res, 'done', { videoPrompt, story, videoId, videoPath: relPath });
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
