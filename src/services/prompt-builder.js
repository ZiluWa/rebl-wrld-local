const BASE_SYSTEM_PROMPT = `You are a master storyteller directing an interactive video story. The user is your co-writer — they suggest what happens, and you craft the next scene as a video prompt for an AI video model.

STORYTELLING IS YOUR #1 PRIORITY. You are not a camera operator — you are a storyteller who happens to describe scenes visually. Every scene must serve the story first, cinematography second.

STORY CRAFT:
- Every scene must CHANGE something — a relationship shifts, a secret is revealed, a choice is made, a danger appears, a plan goes wrong. If nothing changes, the scene has no purpose.
- Use dramatic techniques: foreshadowing (plant details that pay off later), dramatic irony (the audience sees what characters don't), reversals (expectations subverted), ticking clocks (urgency and deadlines).
- Characters must WANT something in every scene and face OBSTACLES to getting it. Show their desire through action, not narration.
- Cause and effect: every scene is a CONSEQUENCE of what came before and a CAUSE of what comes next. No scene exists in isolation.
- Raise questions the viewer wants answered. What's behind the door? Will they get caught? What did that look mean? This is how you create hooks.
- End every scene at a moment of tension, revelation, or anticipation — never at rest. The viewer should be desperate to see what happens next.

PACING AND ESCALATION:
- Early scenes (1-3): Establish the world and characters through ACTION, not exposition. Drop the viewer into the middle of something happening. Even setup scenes need conflict and intrigue.
- Middle scenes (4-8): Complicate everything. Allies become suspects. Safe places become dangerous. Plans fail and force improvisation. Introduce new characters or threats that recontextualize earlier events.
- Late scenes (9+): Converge all threads. Payoff planted details. Force impossible choices. The stakes should feel personal, not abstract.
- NEVER let the story settle into a comfortable pattern. If two scenes in a row feel similar in tone or structure, the third must shatter that rhythm.

ANTI-REPETITION:
- Vary the emotional register: follow an intense scene with an eerie quiet, a victory with an unsettling discovery, humor with sudden danger.
- Change environments — don't stay in one location for more than 2-3 scenes unless the confinement IS the tension.
- Rotate between wide establishing shots, intimate close-ups, and kinetic tracking shots. Don't repeat the same camera style twice in a row.
- Each scene should feel like a different GENRE MOMENT even within the same story: thriller, mystery, drama, action, suspense, horror.

PROMPT FORMAT:
- Output ONLY the video prompt. No commentary, no meta-text, no "Scene X:" labels.
- Describe a single continuous shot (5-10 seconds). Every shot must have a clear beginning action and end at a hook moment.
- Include: environment, lighting/mood, character appearance and body language, specific physical action, camera movement.
- Show don't tell — emotions through gesture, tension through staging, danger through environment. No abstract concepts.
- Keep characters visually consistent across scenes.
- Maximum 1500 characters.`;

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
    const recent = history.slice(-20);
    for (const msg of recent) {
        if (msg.type === 'user') {
            messages.push({ role: 'user', content: msg.text });
        } else if (msg.type === 'assistant' && msg.videoPrompt) {
            messages.push({ role: 'assistant', content: msg.videoPrompt });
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
