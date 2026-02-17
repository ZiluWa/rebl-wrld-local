/**
 * Uploads local images to DashScope's OSS so they can be used as reference
 * images for video generation models (r2v, i2v).
 *
 * Uses DashScope's own upload policy API — no external services needed.
 * Falls back to catbox.moe if DashScope upload fails.
 */
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');
const FormData = require('form-data');
const { WAN_REGION_URLS } = require('../constants');

// In-memory cache: filePath -> { url, mtime }
const urlCache = new Map();

/**
 * Get an OSS upload policy from DashScope.
 */
async function getUploadPolicy(apiKey, region = 'beijing') {
    const baseUrl = WAN_REGION_URLS[region] || WAN_REGION_URLS.beijing;
    const res = await fetch(`${baseUrl}/uploads?action=getPolicy&model=wan2.6-t2v`, {
        method: 'GET',
        headers: {
            'Authorization': `Bearer ${apiKey}`,
        },
        timeout: 15000,
    });

    if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`DashScope getPolicy failed: HTTP ${res.status} ${body}`);
    }

    const data = await res.json();
    if (!data.data) {
        throw new Error(`DashScope getPolicy returned unexpected format: ${JSON.stringify(data).slice(0, 200)}`);
    }
    return data.data;
}

/**
 * Upload a file to DashScope's OSS using the policy credentials.
 */
async function uploadToOss(filePath, policy) {
    const fileName = path.basename(filePath);
    const ext = path.extname(fileName).toLowerCase();
    const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

    const ossKey = `${policy.upload_dir}/${Date.now()}-${fileName}`;

    const form = new FormData();
    form.append('OSSAccessKeyId', policy.oss_access_key_id);
    form.append('policy', policy.policy);
    form.append('Signature', policy.signature);
    form.append('key', ossKey);
    form.append('x-oss-object-acl', policy['x_oss_object_acl'] || 'default');
    form.append('x-oss-forbid-overwrite', 'true');
    form.append('success_action_status', '200');
    form.append('Content-Type', mimeType);
    form.append('file', fs.createReadStream(filePath), {
        filename: fileName,
        contentType: mimeType,
    });

    const uploadUrl = policy.upload_host;
    const res = await fetch(uploadUrl, {
        method: 'POST',
        body: form,
        headers: form.getHeaders(),
        timeout: 60000,
    });

    if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`OSS upload failed: HTTP ${res.status} ${body.slice(0, 200)}`);
    }

    // Return the oss:// URL for use with X-DashScope-OssResourceResolve header
    const ossUrl = `oss://${policy.upload_host.replace('https://', '').replace('http://', '').split('.')[0]}/${ossKey}`;
    return ossUrl;
}

/**
 * Upload a local image file via DashScope OSS and return an oss:// URL.
 * Falls back to catbox.moe if DashScope upload fails.
 *
 * @param {string} filePath - Local file path
 * @param {object} [options] - { apiKey, region }
 * @returns {Promise<{ url: string, isOss: boolean }>}
 */
async function uploadToPublicUrl(filePath, options = {}) {
    const stat = await fs.promises.stat(filePath);
    const cached = urlCache.get(filePath);
    if (cached && cached.mtime === stat.mtimeMs) {
        console.log(`[ImageUploader] Cache hit for ${path.basename(filePath)}`);
        return cached.url;
    }

    // Try DashScope OSS upload first
    if (options.apiKey) {
        try {
            console.log(`[ImageUploader] Uploading ${path.basename(filePath)} via DashScope OSS (${options.region || 'beijing'})...`);
            const policy = await getUploadPolicy(options.apiKey, options.region);
            const ossUrl = await uploadToOss(filePath, policy);
            console.log(`[ImageUploader] DashScope OSS upload successful → ${ossUrl}`);
            urlCache.set(filePath, { url: ossUrl, mtime: stat.mtimeMs });
            return ossUrl;
        } catch (err) {
            console.warn(`[ImageUploader] DashScope OSS upload failed: ${err.message}, falling back to catbox`);
        }
    }

    // Fallback: catbox.moe
    console.log(`[ImageUploader] Uploading ${path.basename(filePath)} via catbox...`);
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
