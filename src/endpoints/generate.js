const express = require('express');
const fs = require('fs');
const path = require('path');
const sanitize = require('sanitize-filename');
const { runPipeline, abortGeneration, sendSSE } = require('../services/generation-pipeline');

const CHARACTERS_DIR = path.resolve(__dirname, '../../data/characters');

const router = express.Router();

// POST /api/generate — main generation endpoint (SSE)
router.post('/', async (req, res) => {
    const { userInput, sessionId, history, characterId } = req.body;

    if (!userInput || !userInput.trim()) {
        return res.status(400).json({ error: 'userInput is required' });
    }

    // Load character data if a character is active
    let character = null;
    if (characterId) {
        try {
            const cardPath = path.join(CHARACTERS_DIR, sanitize(characterId), 'card.json');
            character = JSON.parse(await fs.promises.readFile(cardPath, 'utf-8'));
        } catch {
            // Character not found, proceed without
        }
    }

    // Set up SSE
    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
    });

    // Handle client disconnect
    let aborted = false;
    req.on('close', () => {
        aborted = true;
        abortGeneration();
    });

    try {
        const result = await runPipeline({
            userInput: userInput.trim(),
            history: history || [],
            character,
            res,
        });

        if (!aborted) {
            sendSSE(res, 'complete', result);
            res.end();
        }
    } catch (err) {
        if (!aborted) {
            sendSSE(res, 'error', { error: err.message });
            res.end();
        }
    }
});

module.exports = router;
