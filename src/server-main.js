const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const {
    DATA_DIR, SESSIONS_DIR, VIDEOS_DIR, PUBLIC_DIR,
    SETTINGS_PATH, SECRETS_PATH, DEFAULT_SETTINGS,
} = require('./constants');

const settingsRouter = require('./endpoints/settings');
const sessionsRouter = require('./endpoints/sessions');
const generateRouter = require('./endpoints/generate');
const videosRouter = require('./endpoints/videos');
const charactersRouter = require('./endpoints/characters');
const referencesRouter = require('./endpoints/references');

async function ensureDirectories() {
    const dirs = [DATA_DIR, SESSIONS_DIR, VIDEOS_DIR];
    for (const dir of dirs) {
        await fs.promises.mkdir(dir, { recursive: true });
    }
    // Create default settings if missing
    if (!fs.existsSync(SETTINGS_PATH)) {
        await fs.promises.writeFile(SETTINGS_PATH, JSON.stringify(DEFAULT_SETTINGS, null, 2));
    }
    // Create empty secrets if missing
    if (!fs.existsSync(SECRETS_PATH)) {
        await fs.promises.writeFile(SECRETS_PATH, JSON.stringify({}, null, 2));
    }
}

async function initServer() {
    await ensureDirectories();

    const app = express();

    app.use(cors());
    app.use(express.json({ limit: '10mb' }));

    // Static files
    app.use(express.static(PUBLIC_DIR));

    // API routes
    app.use('/api/settings', settingsRouter);
    app.use('/api/sessions', sessionsRouter);
    app.use('/api/generate', generateRouter);
    app.use('/api/videos', videosRouter);
    app.use('/api/characters', charactersRouter);
    app.use('/api/references', referencesRouter);

    // Error handler
    app.use((err, req, res, next) => {
        console.error('Server error:', err);
        res.status(500).json({ error: err.message || 'Internal server error' });
    });

    return app;
}

module.exports = { initServer };
