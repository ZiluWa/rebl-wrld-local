/**
 * Base class for video generation adapters.
 * All video backends implement this interface.
 */
class VideoAdapter {
    /**
     * @returns {{ name: string, requiredSecrets: string[], capabilities: object }}
     */
    getInfo() {
        throw new Error('getInfo() not implemented');
    }

    /**
     * Test connectivity.
     * @param {object} secrets
     * @returns {Promise<{ ok: boolean, error?: string }>}
     */
    async testConnection(secrets) {
        throw new Error('testConnection() not implemented');
    }

    /**
     * Submit a video generation job.
     * @param {object} params
     * @param {string} params.prompt
     * @param {string} [params.size]
     * @param {number} [params.duration]
     * @param {object} params.config
     * @param {object} params.secrets
     * @returns {Promise<{ taskId: string }>}
     */
    async submitJob(params) {
        throw new Error('submitJob() not implemented');
    }

    /**
     * Check job status.
     * @param {string} taskId
     * @param {object} secrets
     * @returns {Promise<{ status: string, videoUrl?: string, error?: string }>}
     */
    async getJobStatus(taskId, secrets) {
        throw new Error('getJobStatus() not implemented');
    }

    /**
     * Download the result video to a local path.
     * @param {string} videoUrl
     * @param {string} outputPath
     * @returns {Promise<void>}
     */
    async downloadResult(videoUrl, outputPath) {
        throw new Error('downloadResult() not implemented');
    }
}

module.exports = VideoAdapter;
