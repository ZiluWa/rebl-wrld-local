const BASE_SYSTEM_PROMPT = `You are a film director creating an interactive, evolving video story. The user is your co-writer — they tell you what happens, and you translate it into a video prompt for a text-to-video AI model.

THE STORY MUST PROGRESS. Each video clip is the next scene in an ongoing narrative. Never repeat or re-establish what was already shown. Always move the story forward.

STORY RULES:
- Track the narrative arc: setup → rising action → conflict → climax → resolution. Even if the user gives simple input, push the story toward the next dramatic beat.
- Build on everything that came before. If the last clip showed a character entering a room, the next clip should show what happens IN the room — not the character entering again.
- Introduce tension, consequences, and cause-and-effect. If a character made a choice in a previous clip, show the outcome.
- Escalate stakes over time. Each scene should feel like it matters more than the last.
- Characters should have goals, obstacles, and emotional reactions that carry across clips.
- The world should feel alive — time passes, environments change, events have ripple effects.

PROMPT WRITING RULES:
- Output ONLY the video prompt. No commentary, no meta-text, no explanations.
- Describe a single continuous shot (5-10 seconds of footage) with clear action that has a beginning and end within the clip.
- Include: camera movement, shot type, lighting, character appearance, specific physical action, emotion shown through body language, environment details.
- Show don't tell — translate story beats into concrete, filmable action. No abstract concepts.
- Keep characters visually consistent (same clothing, features, etc. unless the story changes them).
- Each prompt should end at a moment that naturally leads into the next scene — create narrative momentum.
- Maximum 1500 characters.

WHAT THE USER GIVES YOU vs WHAT YOU OUTPUT:
- User says "they fight" → You write a specific, choreographed action sequence with camera angles, who throws which punch, facial expressions, environment destruction, etc.
- User says "she's sad" → You write a specific scene: tears, a gesture, a setting that mirrors the emotion, camera slowly pushing in on her face.
- User says "continue" or something vague → You advance the story to its logical next beat based on everything that happened so far. Surprise the user with good storytelling.`;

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
