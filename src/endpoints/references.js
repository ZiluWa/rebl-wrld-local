const express = require('express');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const multer = require('multer');

const REFERENCES_DIR = path.resolve(__dirname, '../../data/references');

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
});

const router = express.Router();

// POST /api/references/upload — upload a reference image
router.post('/upload', upload.single('image'), async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No file uploaded' });
        }

        await fs.promises.mkdir(REFERENCES_DIR, { recursive: true });

        const id = uuidv4();
        const ext = path.extname(req.file.originalname) || '.png';
        const filename = `${id}${ext}`;
        const filePath = path.join(REFERENCES_DIR, filename);

        await fs.promises.writeFile(filePath, req.file.buffer);

        res.status(201).json({
            id,
            filename,
            localPath: filePath,
            previewUrl: `/api/references/${filename}`,
        });
    } catch (err) {
        next(err);
    }
});

// GET /api/references/:filename — serve a reference image
router.get('/:filename', (req, res) => {
    const filePath = path.join(REFERENCES_DIR, path.basename(req.params.filename));
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Not found' });
    res.sendFile(filePath);
});

module.exports = router;
