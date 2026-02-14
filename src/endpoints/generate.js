const express = require('express');
const { runPipeline, abortGeneration, sendSSE } = require('../services/generation-pipeline');

const router = express.Router();

// POST /api/generate — main generation endpoint (SSE)
router.post('/', async (req, res) => {
    const { userInput, sessionId, history } = req.body;

    if (!userInput || !userInput.trim()) {
        return res.status(400).json({ error: 'userInput is required' });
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
