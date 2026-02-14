const express = require('express');
const path = require('path');
const fs = require('fs');
const { VIDEOS_DIR } = require('../constants');

const router = express.Router();

// GET /api/videos/:filename — serve a cached video file
router.get('/:filename', (req, res, next) => {
    const filename = path.basename(req.params.filename);
    const filePath = path.join(VIDEOS_DIR, filename);

    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: 'Video not found' });
    }

    res.sendFile(filePath);
});

// GET /api/videos — list cached videos
router.get('/', async (req, res, next) => {
    try {
        const files = await fs.promises.readdir(VIDEOS_DIR);
        const videos = files.filter(f => f.endsWith('.mp4')).map(f => ({
            filename: f,
            url: `/api/videos/${f}`,
        }));
        res.json(videos);
    } catch (err) {
        next(err);
    }
});

module.exports = router;
