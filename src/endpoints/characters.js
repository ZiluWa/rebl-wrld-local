const express = require('express');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const multer = require('multer');
const writeFileAtomic = require('write-file-atomic');
const sanitize = require('sanitize-filename');
const { parseCardPng, buildVisualSummary } = require('../services/card-parser');

const CHARACTERS_DIR = path.resolve(__dirname, '../../data/characters');

// Multer stores uploaded files in memory so we can parse the PNG buffer
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

const router = express.Router();

// POST /api/characters/import — import a SillyTavern card PNG
router.post('/import', upload.single('card'), async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        const card = parseCardPng(req.file.buffer);
        if (!card) {
            return res.status(400).json({ error: 'Could not parse character card. Make sure it is a SillyTavern PNG card.' });
        }

        const id = uuidv4();
        const charDir = path.join(CHARACTERS_DIR, sanitize(id));
        await fs.promises.mkdir(charDir, { recursive: true });

        // Save the avatar image
        const avatarPath = path.join(charDir, 'avatar.png');
        await fs.promises.writeFile(avatarPath, req.file.buffer);

        // Save the parsed card data
        const charData = {
            id,
            ...card,
            avatarPath: `/api/characters/${id}/avatar`,
            importedAt: Date.now(),
        };
        await writeFileAtomic(path.join(charDir, 'card.json'), JSON.stringify(charData, null, 2));

        res.status(201).json(charData);
    } catch (err) {
        next(err);
    }
});

// GET /api/characters — list all imported characters
router.get('/', async (req, res, next) => {
    try {
        await fs.promises.mkdir(CHARACTERS_DIR, { recursive: true });
        const entries = await fs.promises.readdir(CHARACTERS_DIR, { withFileTypes: true });
        const characters = [];

        for (const entry of entries) {
            if (!entry.isDirectory()) continue;
            const cardPath = path.join(CHARACTERS_DIR, entry.name, 'card.json');
            try {
                const raw = await fs.promises.readFile(cardPath, 'utf-8');
                const card = JSON.parse(raw);
                characters.push({
                    id: card.id,
                    name: card.name,
                    avatarPath: card.avatarPath,
                    tags: card.tags,
                    importedAt: card.importedAt,
                });
            } catch { /* skip broken entries */ }
        }

        characters.sort((a, b) => (b.importedAt || 0) - (a.importedAt || 0));
        res.json(characters);
    } catch (err) {
        next(err);
    }
});

// GET /api/characters/:id — get full character data
router.get('/:id', async (req, res, next) => {
    try {
        const cardPath = path.join(CHARACTERS_DIR, sanitize(req.params.id), 'card.json');
        const raw = await fs.promises.readFile(cardPath, 'utf-8');
        res.json(JSON.parse(raw));
    } catch (err) {
        if (err.code === 'ENOENT') return res.status(404).json({ error: 'Character not found' });
        next(err);
    }
});

// GET /api/characters/:id/avatar — serve avatar image
router.get('/:id/avatar', (req, res) => {
    const avatarPath = path.join(CHARACTERS_DIR, sanitize(req.params.id), 'avatar.png');
    if (!fs.existsSync(avatarPath)) return res.status(404).json({ error: 'Avatar not found' });
    res.sendFile(avatarPath);
});

// DELETE /api/characters/:id — delete a character
router.delete('/:id', async (req, res, next) => {
    try {
        const charDir = path.join(CHARACTERS_DIR, sanitize(req.params.id));
        await fs.promises.rm(charDir, { recursive: true, force: true });
        res.json({ ok: true });
    } catch (err) {
        next(err);
    }
});

module.exports = router;
