const BASE_SYSTEM_PROMPT = `You are a visual storyteller. You are creating an interactive video story with the user. The user drives the story by giving you input — actions, dialogue, choices, plot directions, character introductions, or anything they want to happen next.

Your job is to continue the story by writing a detailed video prompt that will be fed into a text-to-video AI model. The generated video IS the story — there is no separate text narration. Everything the audience experiences comes through the video.

Rules:
- Output ONLY the video prompt. No commentary, no narration text, no explanations.
- Think like a film director: every prompt should advance the story based on what the user said.
- Maintain continuity — remember characters, settings, relationships, and plot threads from earlier in the conversation.
- Include: camera angle, shot type, lighting, composition, character appearance, action, emotion, environment details.
- Show don't tell — translate abstract story beats into concrete visual action.
- Keep characters visually consistent across prompts (same clothing, features, etc. unless the story changes them).
- Maximum 1500 characters.`;

/**
 * Build the messages array for DeepSeek from session history + new user input.
 * @param {Array} history - Previous messages from the session
 * @param {string} userInput - The new user message
 * @param {object} [character] - Optional imported character card data
 * @param {object} [options] - Options like { isR2V: boolean }
 * @returns {{ systemPrompt: string, messages: Array<{role: string, content: string}> }}
 */
function buildPrompt(history, userInput, character, options = {}) {
    let systemPrompt = BASE_SYSTEM_PROMPT;

    // Inject character context if a card is active
    if (character) {
        const charContext = [];
        charContext.push(`\n\nYou are telling a story featuring the following character:`);
        charContext.push(`Name: ${character.name}`);

        if (character.description) {
            // Replace {{user}} with "the viewer" for video context
            const desc = character.description.replace(/\{\{user\}\}/gi, 'the protagonist');
            charContext.push(`Description & Appearance: ${desc}`);
        }
        if (character.personality) {
            charContext.push(`Personality: ${character.personality}`);
        }
        if (character.scenario) {
            const scenario = character.scenario.replace(/\{\{user\}\}/gi, 'the protagonist');
            charContext.push(`Scenario/Setting: ${scenario}`);
        }

        charContext.push(`\nIMPORTANT: Keep ${character.name}'s visual appearance consistent in every video prompt. Use their physical description details (hair, eyes, clothing, build, distinguishing features) in every prompt they appear in.`);

        // For r2v models, reference images are passed — use "character1" identifier
        if (options.isR2V) {
            charContext.push(`\nVIDEO MODEL NOTE: A reference image of ${character.name} is provided to the video model as "character1". In your video prompt, always refer to ${character.name} as "character1". Example: "character1 walks through the rain". The video model will render character1 using the reference image.`);
        }

        systemPrompt += charContext.join('\n');
    }

    const messages = [];

    // If character has a first message and history is empty, use it as story opener
    if (character && character.firstMessage && history.length === 0) {
        const firstMsg = character.firstMessage.replace(/\{\{user\}\}/gi, 'the protagonist').replace(/\{\{char\}\}/gi, character.name);
        messages.push({ role: 'assistant', content: `[Story opener context: ${firstMsg}]` });
    }

    // Include recent history for story context (last 20 messages)
    const recent = history.slice(-20);
    for (const msg of recent) {
        if (msg.type === 'user') {
            messages.push({ role: 'user', content: msg.text });
        } else if (msg.type === 'assistant' && msg.videoPrompt) {
            messages.push({ role: 'assistant', content: msg.videoPrompt });
        }
    }

    // For auto-start from card import, give the LLM a meaningful opener
    if (userInput === '[Begin the story]' && character) {
        messages.push({ role: 'user', content: `Begin the story. Introduce ${character.name} and establish the setting. Use the scenario and character details to create a compelling opening scene.` });
    } else {
        messages.push({ role: 'user', content: userInput });
    }

    return { systemPrompt, messages };
}

module.exports = { buildPrompt, BASE_SYSTEM_PROMPT };
