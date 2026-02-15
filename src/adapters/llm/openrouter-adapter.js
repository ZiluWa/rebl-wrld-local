const fetch = require('node-fetch');
const LLMAdapter = require('./llm-adapter');

class OpenRouterAdapter extends LLMAdapter {
    constructor() {
        super();
        this._abortController = null;
    }

    getInfo() {
        return {
            name: 'openrouter',
            requiredSecrets: ['openrouterApiKey'],
        };
    }

    async testConnection(secrets) {
        try {
            const res = await fetch('https://openrouter.ai/api/v1/models', {
                headers: { 'Authorization': `Bearer ${secrets.openrouterApiKey}` },
            });
            if (res.ok) return { ok: true };
            const body = await res.text();
            return { ok: false, error: `HTTP ${res.status}: ${body}` };
        } catch (err) {
            return { ok: false, error: err.message };
        }
    }

    async generate({ messages, systemPrompt, config, secrets, onToken, lastFramePath }) {
        this._abortController = new AbortController();

        const finalMessages = [
            { role: 'system', content: systemPrompt },
        ];

        // Build messages, injecting the last frame image into the final user message
        for (let i = 0; i < messages.length; i++) {
            const msg = messages[i];
            const isLastUser = msg.role === 'user' && i === messages.length - 1;

            if (isLastUser && lastFramePath) {
                // Multimodal: send image + text as the user message
                const fs = require('fs');
                const imageData = fs.readFileSync(lastFramePath);
                const base64 = imageData.toString('base64');
                const ext = lastFramePath.split('.').pop().toLowerCase();
                const mimeType = ext === 'png' ? 'image/png' : 'image/jpeg';

                finalMessages.push({
                    role: 'user',
                    content: [
                        {
                            type: 'image_url',
                            image_url: { url: `data:${mimeType};base64,${base64}` },
                        },
                        {
                            type: 'text',
                            text: `[This image is the last frame from the previous video — it shows what the scene currently looks like. Use it as visual context for what happens next.]\n\n${msg.content}`,
                        },
                    ],
                });
            } else {
                finalMessages.push(msg);
            }
        }

        const body = {
            model: config.model || 'google/gemini-3-pro-preview',
            messages: finalMessages,
            max_tokens: config.maxTokens || 1024,
            temperature: config.temperature ?? 0.7,
            stream: true,
        };

        const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${secrets.openrouterApiKey}`,
            },
            body: JSON.stringify(body),
            signal: this._abortController.signal,
        });

        if (!res.ok) {
            const errBody = await res.text();
            throw new Error(`OpenRouter API error ${res.status}: ${errBody}`);
        }

        let fullText = '';
        let usage = null;
        const reader = res.body;

        await new Promise((resolve, reject) => {
            let buffer = '';

            reader.on('data', (chunk) => {
                buffer += chunk.toString();
                const lines = buffer.split('\n');
                buffer = lines.pop();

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

module.exports = OpenRouterAdapter;
