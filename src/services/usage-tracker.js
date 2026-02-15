/**
 * Tracks API usage and estimated costs.
 */
const fs = require('fs');
const path = require('path');
const writeFileAtomic = require('write-file-atomic');

const USAGE_PATH = path.resolve(__dirname, '../../data/usage.json');

const DEFAULT_USAGE = {
    llm: { inputTokens: 0, outputTokens: 0, calls: 0 },
    video: { totalSeconds: 0, calls: 0 },
    generations: 0,
};

// Approximate pricing (USD)
const PRICING = {
    deepseek: { inputPerMToken: 0.27, outputPerMToken: 1.10 },
    // Wan pricing per second varies by resolution tier
    wan: {
        '720': 0.033,   // ~¥0.24/sec
        '1080': 0.055,  // ~¥0.40/sec
    },
};

async function loadUsage() {
    try {
        const raw = await fs.promises.readFile(USAGE_PATH, 'utf-8');
        return { ...DEFAULT_USAGE, ...JSON.parse(raw) };
    } catch {
        return { ...DEFAULT_USAGE };
    }
}

async function saveUsage(usage) {
    await writeFileAtomic(USAGE_PATH, JSON.stringify(usage, null, 2));
}

async function recordLLMUsage(inputTokens, outputTokens) {
    const usage = await loadUsage();
    usage.llm.inputTokens += inputTokens || 0;
    usage.llm.outputTokens += outputTokens || 0;
    usage.llm.calls += 1;
    await saveUsage(usage);
}

async function recordVideoUsage(durationSec, resolution) {
    const usage = await loadUsage();
    usage.video.totalSeconds += durationSec || 0;
    usage.video.calls += 1;
    usage.generations += 1;
    await saveUsage(usage);
}

function estimateCosts(usage) {
    const llmCost =
        (usage.llm.inputTokens / 1_000_000) * PRICING.deepseek.inputPerMToken +
        (usage.llm.outputTokens / 1_000_000) * PRICING.deepseek.outputPerMToken;

    // Approximate video cost at 720p rate
    const videoCost = usage.video.totalSeconds * (PRICING.wan['720'] || 0.033);

    return {
        llm: Math.round(llmCost * 1000) / 1000,
        video: Math.round(videoCost * 1000) / 1000,
        total: Math.round((llmCost + videoCost) * 1000) / 1000,
    };
}

module.exports = { loadUsage, recordLLMUsage, recordVideoUsage, estimateCosts };
