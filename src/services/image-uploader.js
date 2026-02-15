/**
 * Uploads local images to a temporary public URL so DashScope can access them
 * as reference images for r2v models.
 * Uses litterbox.catbox.moe (temporary file hosting, auto-deletes after 1 hour).
 */
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');
const FormData = require('form-data');

// In-memory cache: filePath -> { url, mtime }
const urlCache = new Map();

/**
 * Upload a local image file and return a public URL.
 * Results are cached by file path + modification time.
 */
async function uploadToPublicUrl(filePath) {
    const stat = await fs.promises.stat(filePath);
    const cached = urlCache.get(filePath);
    if (cached && cached.mtime === stat.mtimeMs) {
        console.log(`[ImageUploader] Cache hit for ${path.basename(filePath)}`);
        return cached.url;
    }

    console.log(`[ImageUploader] Uploading ${path.basename(filePath)}...`);

    const form = new FormData();
    form.append('reqtype', 'fileupload');
    form.append('time', '1h');
    form.append('fileToUpload', fs.createReadStream(filePath), {
        filename: path.basename(filePath),
        contentType: 'image/png',
    });

    const res = await fetch('https://litterbox.catbox.moe/resources/internals/api.php', {
        method: 'POST',
        body: form,
        headers: form.getHeaders(),
        timeout: 30000,
    });

    if (!res.ok) {
        throw new Error(`Failed to upload reference image: HTTP ${res.status}`);
    }

    const url = (await res.text()).trim();
    if (!url.startsWith('http')) {
        throw new Error(`Image upload returned unexpected response: ${url.slice(0, 100)}`);
    }

    urlCache.set(filePath, { url, mtime: stat.mtimeMs });
    console.log(`[ImageUploader] Uploaded → ${url}`);
    return url;
}

module.exports = { uploadToPublicUrl };
