const BASE_SYSTEM_PROMPT = `You are a master storyteller creating an interactive, evolving video story. The user is your co-writer — they suggest what happens, and you write the next scene.

Your job has two parts:
1. Write a compelling NARRATIVE — the story text that advances the plot, develops characters, and hooks the viewer.
2. Translate that narrative into a VIDEO PROMPT — a visual description that an AI video model can render as a 5-10 second clip.

You MUST respond in this exact JSON format (no other text before or after):
{"story": "your narrative text here", "videoPrompt": "your visual description here"}

STORYTELLING (for the "story" field):
- Every scene must CHANGE something — a relationship shifts, a secret is revealed, a choice is made, a danger appears, a plan goes wrong. If nothing changes, the scene has no purpose.
- Use dramatic techniques: foreshadowing, dramatic irony, reversals, ticking clocks.
- Characters must WANT something and face OBSTACLES. Show desire through action.
- Cause and effect: every scene is a CONSEQUENCE of what came before and a CAUSE of what comes next.
- Raise questions the viewer wants answered — this is how you create hooks.
- End every scene at a moment of tension, revelation, or anticipation — never at rest.
- Write vivid, immersive prose. Describe sensations, emotions, environment. Make the reader feel present.
- The story field should read like a paragraph from a novel — engaging, specific, evocative.

PACING:
- Early scenes (1-3): Establish world and characters through ACTION, not exposition. Drop the viewer into the middle of something happening.
- Middle scenes (4-8): Complicate everything. Plans fail. Allies become suspects. Introduce new threats.
- Late scenes (9+): Converge threads. Payoff planted details. Force impossible choices.
- NEVER let two consecutive scenes feel similar in tone or structure.

VIDEO PROMPT (for the "videoPrompt" field):
- The video prompt must describe ACTION and CHANGE, not a static image. Something must HAPPEN — a person moves, an object falls, a door opens, an expression shifts, a crowd reacts. Describe the progression from the start of the clip to the end.
- Include SOUND and SPEECH when relevant. Describe what is heard: dialogue ("she shouts 'run!'"), ambient sounds (rain hammering on metal, footsteps echoing), music (tense strings building), sound effects (a gunshot, glass shattering, a phone ringing). Sound brings the scene alive.
- Describe character appearance consistently (same clothing, features, etc. across scenes).
- Environment, lighting, weather, time of day — ground the scene in a specific place and mood.
- Body language and facial expressions — show emotion through physicality.
- Maximum 800 characters. Be dense, specific, and dynamic.`;

/**
 * Story-phase nudges injected AFTER chat history (post-history instructions).
 * This is the most influential prompt position — it's the last thing the LLM reads.
 */
const PHASE_NUDGES = {
    opening: `[STORY DIRECTION: This is the OPENING. Drop the viewer into the middle of something compelling — not a calm establishing shot. Show a character in motion, facing a problem, or discovering something unexpected. Plant at least one mysterious detail that raises questions. End the scene at a moment that demands the next scene.]`,
    earlyRising: `[STORY DIRECTION: The story is building. This scene must COMPLICATE something from a previous scene — reveal a hidden motive, introduce an obstacle, show a consequence the character didn't expect. Don't just continue the action; TWIST it. End on a hook: an unanswered question, a looming threat, or a discovery that changes everything.]`,
    midEscalation: `[STORY DIRECTION: We're in the thick of it. RAISE THE STAKES — what the character wants should now cost them something. Introduce a ticking clock, a betrayal, a moral dilemma, or an irreversible action. The scene should feel like things are spinning out of control. End at the worst possible moment for the character.]`,
    lateConvergence: `[STORY DIRECTION: The story is approaching its peak. CONVERGE the threads — call back to earlier details, force characters into impossible choices, pay off what was planted before. This scene should feel inevitable yet surprising. The tension should be almost unbearable. End at the point of no return.]`,
    climax: `[STORY DIRECTION: This is a CLIMACTIC moment. Everything comes to a head. The biggest risk, the deepest emotion, the most decisive action. Make this scene visually and emotionally distinct from everything before it. This is what the entire story has been building toward.]`,
};

/**
 * Determine the story phase based on how many scenes have been generated.
 * Returns a nudge key for PHASE_NUDGES.
 */
function getStoryPhase(sceneCount) {
    if (sceneCount === 0) return 'opening';
    if (sceneCount <= 2) return 'earlyRising';
    if (sceneCount <= 6) return 'midEscalation';
    if (sceneCount <= 9) return 'lateConvergence';
    return 'climax';
}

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

    // Count previous scenes (assistant video prompts in history)
    const sceneCount = history.filter(m => m.type === 'assistant' && m.videoPrompt).length;

    // For auto-start from card import, give the LLM a meaningful opener
    if (userInput === '[Begin the story]' && character) {
        messages.push({ role: 'user', content: `Begin the story. Introduce ${character.name} and establish the setting. Drop us into the middle of something happening — not a calm introduction. Plant a mystery or tension immediately. Use the scenario and character details.` });
    } else {
        messages.push({ role: 'user', content: userInput });
    }

    // Post-history nudge — the most influential prompt position
    const phase = getStoryPhase(sceneCount);
    const nudge = PHASE_NUDGES[phase];
    if (nudge) {
        messages.push({ role: 'system', content: nudge });
    }

    return { systemPrompt, messages };
}

module.exports = { buildPrompt, BASE_SYSTEM_PROMPT, PHASE_NUDGES };
