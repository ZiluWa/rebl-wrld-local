const express = require('express');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const writeFileAtomic = require('write-file-atomic');
const sanitize = require('sanitize-filename');
const { SESSIONS_DIR } = require('../constants');

const router = express.Router();

// GET /api/sessions — list all sessions
router.get('/', async (req, res, next) => {
    try {
        const files = await fs.promises.readdir(SESSIONS_DIR);
        const sessions = [];
        for (const file of files) {
            if (!file.endsWith('.jsonl')) continue;
            const filePath = path.join(SESSIONS_DIR, file);
            const content = await fs.promises.readFile(filePath, 'utf-8');
            const firstLine = content.split('\n')[0];
            if (firstLine) {
                try {
                    sessions.push(JSON.parse(firstLine));
                } catch { /* skip malformed */ }
            }
        }
        // Starred sessions first, then by most recent
        sessions.sort((a, b) => {
            if (a.starred && !b.starred) return -1;
            if (!a.starred && b.starred) return 1;
            return (b.updatedAt || 0) - (a.updatedAt || 0);
        });
        res.json(sessions);
    } catch (err) {
        next(err);
    }
});

// POST /api/sessions — create new session
router.post('/', async (req, res, next) => {
    try {
        const id = uuidv4();
        const now = Date.now();
        const metadata = {
            id,
            title: req.body.title || 'New Session',
            createdAt: now,
            updatedAt: now,
        };
        const filePath = path.join(SESSIONS_DIR, sanitize(`${id}.jsonl`));
        await writeFileAtomic(filePath, JSON.stringify(metadata) + '\n');
        res.status(201).json(metadata);
    } catch (err) {
        next(err);
    }
});

// GET /api/sessions/:id — load session (metadata + all messages)
router.get('/:id', async (req, res, next) => {
    try {
        const filePath = sessionPath(req.params.id);
        if (!fs.existsSync(filePath)) {
            return res.status(404).json({ error: 'Session not found' });
        }
        const content = await fs.promises.readFile(filePath, 'utf-8');
        const lines = content.trim().split('\n').filter(Boolean);
        const metadata = JSON.parse(lines[0]);
        const messages = lines.slice(1).map(line => JSON.parse(line));
        res.json({ ...metadata, messages });
    } catch (err) {
        next(err);
    }
});

// POST /api/sessions/:id/messages — append a message to session
router.post('/:id/messages', async (req, res, next) => {
    try {
        const filePath = sessionPath(req.params.id);
        if (!fs.existsSync(filePath)) {
            return res.status(404).json({ error: 'Session not found' });
        }
        const message = {
            ...req.body,
            timestamp: Date.now(),
        };
        await fs.promises.appendFile(filePath, JSON.stringify(message) + '\n');
        // Update metadata timestamp
        await updateSessionTimestamp(filePath);
        res.status(201).json(message);
    } catch (err) {
        next(err);
    }
});

// PATCH /api/sessions/:id — update session metadata (title, etc.)
router.patch('/:id', async (req, res, next) => {
    try {
        const filePath = sessionPath(req.params.id);
        if (!fs.existsSync(filePath)) {
            return res.status(404).json({ error: 'Session not found' });
        }
        const content = await fs.promises.readFile(filePath, 'utf-8');
        const lines = content.split('\n');
        if (lines[0]) {
            const metadata = JSON.parse(lines[0]);
            if (req.body.title !== undefined) metadata.title = req.body.title;
            if (req.body.activeLeafId !== undefined) metadata.activeLeafId = req.body.activeLeafId;
            if (req.body.starred !== undefined) metadata.starred = req.body.starred;
            metadata.updatedAt = Date.now();
            lines[0] = JSON.stringify(metadata);
            await writeFileAtomic(filePath, lines.join('\n'));
            res.json(metadata);
        } else {
            res.status(400).json({ error: 'Empty session file' });
        }
    } catch (err) {
        next(err);
    }
});

// DELETE /api/sessions/:id — delete session
router.delete('/:id', async (req, res, next) => {
    try {
        const filePath = sessionPath(req.params.id);
        if (fs.existsSync(filePath)) {
            await fs.promises.unlink(filePath);
        }
        res.json({ ok: true });
    } catch (err) {
        next(err);
    }
});

function sessionPath(id) {
    return path.join(SESSIONS_DIR, sanitize(`${id}.jsonl`));
}

async function updateSessionTimestamp(filePath) {
    const content = await fs.promises.readFile(filePath, 'utf-8');
    const lines = content.split('\n');
    if (lines[0]) {
        const metadata = JSON.parse(lines[0]);
        metadata.updatedAt = Date.now();
        lines[0] = JSON.stringify(metadata);
        await writeFileAtomic(filePath, lines.join('\n'));
    }
}

module.exports = router;
