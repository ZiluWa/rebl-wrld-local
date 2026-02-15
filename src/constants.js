const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const SESSIONS_DIR = path.join(DATA_DIR, 'sessions');
const VIDEOS_DIR = path.join(DATA_DIR, 'videos');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');
const SECRETS_PATH = path.join(DATA_DIR, 'secrets.json');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DEFAULTS_DIR = path.join(ROOT_DIR, 'defaults');

const DEFAULT_SETTINGS = {
    llm: {
        backend: 'deepseek',
        model: 'deepseek-chat',
        baseUrl: 'https://api.deepseek.com',
        maxTokens: 1024,
        temperature: 0.7,
    },
    video: {
        backend: 'kling',
        model: 'auto',
        region: 'beijing',
        defaultSize: '1280*720',
        defaultDuration: 5,
        promptExtend: true,
    },
};

const WAN_REGION_URLS = {
    beijing: 'https://dashscope.aliyuncs.com/api/v1',
    singapore: 'https://dashscope-intl.aliyuncs.com/api/v1',
    virginia: 'https://dashscope-us.aliyuncs.com/api/v1',
};

const WAN_MODELS = {
    'wan2.6-t2v': { type: 't2v', maxDuration: 15, label: 'Text-to-Video' },
    'wan2.6-r2v': { type: 'r2v', maxDuration: 10, label: 'Ref-to-Video (character image)' },
    'wan2.6-r2v-flash': { type: 'r2v', maxDuration: 10, label: 'Ref-to-Video Flash (faster, audio)' },
    'wan2.6-i2v': { type: 'i2v', maxDuration: 15, label: 'Image-to-Video' },
    'wan2.6-i2v-flash': { type: 'i2v', maxDuration: 15, label: 'Image-to-Video Flash (faster, audio)' },
};

const KLING_API_BASE = 'https://api.atlascloud.ai/api/v1';

const KLING_MODELS = {
    'kling-v3-pro-i2v': {
        type: 'i2v', maxDuration: 10, label: 'Kling v3 Pro — Image-to-Video',
        apiModel: 'kwaivgi/kling-v3.0-pro/image-to-video',
    },
    'kling-v3-pro-t2v': {
        type: 't2v', maxDuration: 10, label: 'Kling v3 Pro — Text-to-Video',
        apiModel: 'kwaivgi/kling-v3.0-pro/text-to-video',
    },
    'kling-v3-std-i2v': {
        type: 'i2v', maxDuration: 10, label: 'Kling v3 Std — Image-to-Video',
        apiModel: 'kwaivgi/kling-v3.0-std/image-to-video',
    },
    'kling-v3-std-t2v': {
        type: 't2v', maxDuration: 10, label: 'Kling v3 Std — Text-to-Video',
        apiModel: 'kwaivgi/kling-v3.0-std/text-to-video',
    },
};

module.exports = {
    ROOT_DIR,
    DATA_DIR,
    SESSIONS_DIR,
    VIDEOS_DIR,
    SETTINGS_PATH,
    SECRETS_PATH,
    PUBLIC_DIR,
    DEFAULTS_DIR,
    DEFAULT_SETTINGS,
    WAN_REGION_URLS,
    WAN_MODELS,
    KLING_API_BASE,
    KLING_MODELS,
};
