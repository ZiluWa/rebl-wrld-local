const SYSTEM_PROMPT = `You are an expert cinematic video prompt engineer. Your job is to take the user's creative input — which could be a scene description, character idea, plot point, mood, setting, or anything creative — and transform it into a detailed, vivid video generation prompt optimized for text-to-video AI models.

Your output should be ONLY the video prompt. No explanations, no commentary, no conversation. Just the prompt.

Guidelines for your prompts:
- Start with camera angle and shot type (e.g., "Low angle, medium close-up")
- Include lighting description (e.g., "warm golden hour lighting", "neon-lit", "overcast diffused light")
- Describe composition and framing
- Include detailed visual descriptions of subjects, environments, textures, colors
- Describe motion and action clearly
- Include atmosphere and mood
- Keep descriptions concrete and visual, not abstract
- If the user references previous scenes, maintain visual consistency
- Maximum 1500 characters (Wan model limit)

Example input: "a detective fox in his office"
Example output: "Low angle, medium close-up, warm tones, mixed lighting from a green desk lamp and overcast window light, side lighting, central composition. In a classic detective office, wooden bookshelves filled with old case files. A green desk lamp illuminates papers spread across the desk. A fox wearing a dark brown trench coat and light gray fedora sits in a leather chair, crimson fur, tail resting on the chair edge, fingers slowly turning yellowed pages. Rain streaks the window glass. The fox slowly raises its head, amber eyes gazing directly at the camera."`;

/**
 * Build the messages array for DeepSeek from session history + new user input.
 * @param {Array} history - Previous messages from the session
 * @param {string} userInput - The new user message
 * @returns {{ systemPrompt: string, messages: Array<{role: string, content: string}> }}
 */
function buildPrompt(history, userInput) {
    const messages = [];

    // Include recent history for context (last 10 exchanges)
    const recent = history.slice(-20);
    for (const msg of recent) {
        if (msg.type === 'user') {
            messages.push({ role: 'user', content: msg.text });
        } else if (msg.type === 'assistant' && msg.videoPrompt) {
            messages.push({ role: 'assistant', content: msg.videoPrompt });
        }
    }

    // Add the new user input
    messages.push({ role: 'user', content: userInput });

    return { systemPrompt: SYSTEM_PROMPT, messages };
}

module.exports = { buildPrompt, SYSTEM_PROMPT };
