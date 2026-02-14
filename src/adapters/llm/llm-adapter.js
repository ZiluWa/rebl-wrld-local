/**
 * Base class for LLM adapters.
 * All LLM backends implement this interface.
 */
class LLMAdapter {
    /**
     * @returns {{ name: string, requiredSecrets: string[] }}
     */
    getInfo() {
        throw new Error('getInfo() not implemented');
    }

    /**
     * Test connectivity with the given secrets.
     * @param {object} secrets
     * @returns {Promise<{ ok: boolean, error?: string }>}
     */
    async testConnection(secrets) {
        throw new Error('testConnection() not implemented');
    }

    /**
     * Generate a response from the LLM.
     * @param {object} params
     * @param {Array<{role: string, content: string}>} params.messages
     * @param {string} params.systemPrompt
     * @param {object} params.config - model, maxTokens, temperature, etc.
     * @param {object} params.secrets
     * @param {function(string): void} params.onToken - streaming callback
     * @returns {Promise<{ text: string, meta?: object }>}
     */
    async generate(params) {
        throw new Error('generate() not implemented');
    }

    /**
     * Abort any in-progress generation.
     */
    abort() {
        // Default no-op; subclasses override if needed
    }
}

module.exports = LLMAdapter;
