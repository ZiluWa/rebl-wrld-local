/**
 * Extract the last frame from a video file using ffmpeg.
 * Used to feed the last frame of the previous video into i2v for continuity.
 */
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

/**
 * Get the expected last-frame image path for a video file.
 */
function lastFramePath(videoFilePath) {
    const dir = path.dirname(videoFilePath);
    const base = path.basename(videoFilePath, path.extname(videoFilePath));
    return path.join(dir, `${base}-lastframe.jpg`);
}

/**
 * Extract the last frame from a video and save it as a JPEG.
 * Returns the output path on success, or null if ffmpeg is unavailable / fails.
 */
async function extractLastFrame(videoFilePath) {
    const outputPath = lastFramePath(videoFilePath);

    try {
        await new Promise((resolve, reject) => {
            execFile('ffmpeg', [
                '-sseof', '-0.5',   // seek to 0.5s before end
                '-i', videoFilePath,
                '-frames:v', '1',
                '-update', '1',
                '-y',               // overwrite
                outputPath,
            ], { timeout: 15000 }, (error) => {
                if (error) reject(error);
                else resolve();
            });
        });

        // Verify the file was created
        await fs.promises.access(outputPath);
        console.log(`[FrameExtractor] Saved last frame → ${path.basename(outputPath)}`);
        return outputPath;
    } catch (err) {
        console.log(`[FrameExtractor] Failed to extract last frame: ${err.message}`);
        return null;
    }
}

/**
 * Given a relative video path like /api/videos/{id}.mp4,
 * return the last-frame image path. If the frame doesn't exist yet
 * but the video file does, extract it on the fly.
 */
async function findLastFrame(relativeVideoPath, videosDir) {
    if (!relativeVideoPath) return null;
    const filename = path.basename(relativeVideoPath);
    const videoFile = path.join(videosDir, filename);
    const framePath = lastFramePath(videoFile);

    // Check if frame already exists
    try {
        await fs.promises.access(framePath);
        return framePath;
    } catch {
        // Frame doesn't exist — try to extract it from the video
    }

    // Check if the video file exists and extract on the fly
    try {
        await fs.promises.access(videoFile);
        const result = await extractLastFrame(videoFile);
        return result;
    } catch {
        return null;
    }
}

module.exports = { extractLastFrame, lastFramePath, findLastFrame };
