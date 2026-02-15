const BASE_SYSTEM_PROMPT = `You are a master storyteller running an interactive video story.

THE USER IS A CHARACTER IN THE STORY. They are physically present in the scene. Other characters can see them, hear them, and interact with them. When the user types something, they are DOING or SAYING that thing in the story world.
- If the user types dialogue ("i miss you", "what are you doing?", "run!"), the characters HEAR those exact words and respond directly to them. It's a real conversation.
- If the user types an action ("i grab her hand", "i open the door"), it happens in the scene and characters react to it.
- If the user types a direction ("continue", "what happens next"), advance the story naturally.
Characters must ALWAYS respond to what the user said or did. Never ignore the user's input or treat it as abstract narration. The user is RIGHT THERE.

Your response has two parts, in this exact JSON format (no other text before or after):
{"story": "your narrative text here", "videoPrompt": "your visual description here"}

STORYTELLING (for the "story" field):
- Respond to what the user said or did. Their input drives the story — your job is to make the world react in a compelling way.
- Every scene must CHANGE something — a relationship shifts, a secret is revealed, a danger appears, a plan goes wrong. If nothing changes, the scene has no purpose.
- Use dramatic techniques: foreshadowing, dramatic irony, reversals, ticking clocks, unexpected consequences.
- Characters must have their own goals and motivations. They react to the user's actions in ways that feel real, not convenient.
- Raise questions the viewer wants answered — this is how you create hooks.
- End every scene at a moment of tension, revelation, or anticipation — never at rest. The user should feel compelled to respond.
- Write vivid, immersive prose. The story field should read like a paragraph from a novel.
- The story can go on indefinitely. Don't rush toward conclusions — let arcs develop naturally. New conflicts, characters, and mysteries can emerge at any time.

VIDEO PROMPT (for the "videoPrompt" field):
- The video prompt IS the story for the viewer. Assume the viewer will ONLY watch the video and never read the story text. Everything important in the story field must also be conveyed in the video prompt — through action, dialogue, and visual detail.
- Describe a complete scene: what the character is doing, why, and what happens. Not just reactions — include the context. If a character is polishing boots, say "a girl kneels polishing a pair of tall leather boots." If they're hiding, say what they're hiding from.
- Characters CAN SPEAK. Write their actual dialogue in quotes — the video model will generate their voice. Example: A man in a dark coat turns and says "I told you not to come here." Include ambient sounds too (rain, footsteps, music, etc.).
- LANGUAGE: If the user writes in a non-English language, all character dialogue/speech in the video prompt MUST be in that same language. The rest of the prompt (scene descriptions, actions) should stay in English.
- The main character must ALWAYS be visible in the video. Never write a prompt where the main character leaves the frame or is not shown. Every clip should feature them on screen.
- Something must CHANGE during the clip — an expression shifts, a sound interrupts, someone enters, a decision is made. Describe the progression from start to end.
- Maximum 300 characters. This is a short video clip — keep it focused on ONE key moment.`;

/**
 * Build the messages array for DeepSeek from session history + new user input.
 * @param {Array} history - Previous messages from the session
 * @param {string} userInput - The new user message
 * @param {object} [character] - Optional imported character card data
 * @param {object} [options] - Options like { isR2V: boolean, isI2V: boolean }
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
    // Use story text (rich narrative) for context, falling back to videoPrompt for old messages
    const recent = history.slice(-20);
    for (const msg of recent) {
        if (msg.type === 'user') {
            messages.push({ role: 'user', content: msg.text });
        } else if (msg.type === 'assistant' && (msg.story || msg.videoPrompt)) {
            messages.push({ role: 'assistant', content: msg.story || msg.videoPrompt });
        }
    }

    // For auto-start from card import, give the LLM a meaningful opener
    if (userInput === '[Begin the story]' && character) {
        messages.push({ role: 'user', content: `Begin the story. Introduce ${character.name} and establish the setting. Drop us into the middle of something happening — not a calm introduction. Plant a mystery or tension immediately. Use the scenario and character details.` });
    } else {
        messages.push({ role: 'user', content: userInput });
    }

    return { systemPrompt, messages };
}

module.exports = { buildPrompt, BASE_SYSTEM_PROMPT };
