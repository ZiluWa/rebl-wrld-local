const fetch = require('node-fetch');
const LLMAdapter = require('./llm-adapter');

class DeepSeekAdapter extends LLMAdapter {
    constructor() {
        super();
        this._abortController = null;
    }

    getInfo() {
        return {
            name: 'deepseek',
            requiredSecrets: ['deepseekApiKey'],
        };
    }

    async testConnection(secrets) {
        try {
            const res = await fetch('https://api.deepseek.com/models', {
                headers: { 'Authorization': `Bearer ${secrets.deepseekApiKey}` },
            });
            if (res.ok) return { ok: true };
            const body = await res.text();
            return { ok: false, error: `HTTP ${res.status}: ${body}` };
        } catch (err) {
            return { ok: false, error: err.message };
        }
    }

    async generate({ messages, systemPrompt, config, secrets, onToken }) {
        this._abortController = new AbortController();

        const baseUrl = (config.baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '');
        const body = {
            model: config.model || 'deepseek-chat',
            messages: [
                { role: 'system', content: systemPrompt },
                ...messages,
            ],
            max_tokens: config.maxTokens || 1024,
            temperature: config.temperature ?? 0.7,
            stream: true,
            stream_options: { include_usage: true },
        };

        const res = await fetch(`${baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${secrets.deepseekApiKey}`,
            },
            body: JSON.stringify(body),
            signal: this._abortController.signal,
        });

        if (!res.ok) {
            const errBody = await res.text();
            throw new Error(`DeepSeek API error ${res.status}: ${errBody}`);
        }

        let fullText = '';
        let usage = null;
        const reader = res.body;

        await new Promise((resolve, reject) => {
            let buffer = '';

            reader.on('data', (chunk) => {
                buffer += chunk.toString();
                const lines = buffer.split('\n');
                buffer = lines.pop(); // keep incomplete line in buffer

                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed || !trimmed.startsWith('data: ')) continue;
                    const data = trimmed.slice(6);
                    if (data === '[DONE]') continue;

                    try {
                        const parsed = JSON.parse(data);
                        const delta = parsed.choices?.[0]?.delta?.content;
                        if (delta) {
                            fullText += delta;
                            if (onToken) onToken(delta);
                        }
                        if (parsed.usage) {
                            usage = parsed.usage;
                        }
                    } catch {
                        // skip malformed chunks
                    }
                }
            });

            reader.on('end', resolve);
            reader.on('error', reject);
        });

        this._abortController = null;
        return {
            text: fullText,
            usage: usage ? {
                inputTokens: usage.prompt_tokens || 0,
                outputTokens: usage.completion_tokens || 0,
            } : null,
        };
    }

    abort() {
        if (this._abortController) {
            this._abortController.abort();
            this._abortController = null;
        }
    }
}

module.exports = DeepSeekAdapter;
