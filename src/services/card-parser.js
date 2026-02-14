/**
 * Parse SillyTavern character card PNG files.
 * Extracts the embedded JSON from PNG tEXt chunks (keyword: "chara").
 */

/**
 * Extract character data from a SillyTavern PNG card.
 * @param {Buffer} pngBuffer - The raw PNG file buffer
 * @returns {object|null} Parsed character data, or null if not a valid card
 */
function parseCardPng(pngBuffer) {
    // Verify PNG signature
    const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    if (pngBuffer.length < 8 || !pngBuffer.slice(0, 8).equals(PNG_SIG)) {
        return null;
    }

    let offset = 8;
    while (offset + 12 <= pngBuffer.length) {
        const len = pngBuffer.readUInt32BE(offset);
        const type = pngBuffer.slice(offset + 4, offset + 8).toString('ascii');

        if (offset + 8 + len > pngBuffer.length) break;
        const data = pngBuffer.slice(offset + 8, offset + 8 + len);

        if (type === 'tEXt') {
            const nullIdx = data.indexOf(0);
            if (nullIdx >= 0) {
                const keyword = data.slice(0, nullIdx).toString('ascii');
                if (keyword === 'chara') {
                    const b64 = data.slice(nullIdx + 1).toString('utf-8');
                    try {
                        const json = Buffer.from(b64, 'base64').toString('utf-8');
                        const parsed = JSON.parse(json);
                        return normalizeCard(parsed);
                    } catch {
                        return null;
                    }
                }
            }
        }

        offset += 12 + len;
    }

    return null;
}

/**
 * Normalize card data from V1 or V2 format into a consistent structure.
 */
function normalizeCard(raw) {
    // V2 format wraps data in a `data` field
    const d = raw.data || raw;

    return {
        name: d.name || 'Unknown',
        description: d.description || '',
        personality: d.personality || '',
        scenario: d.scenario || '',
        firstMessage: d.first_mes || '',
        exampleMessages: d.mes_example || '',
        systemPrompt: d.system_prompt || '',
        creatorNotes: d.creator_notes || '',
        tags: d.tags || [],
        // V2 specific
        characterBook: d.character_book || null,
        spec: raw.spec || 'chara_card_v1',
    };
}

/**
 * Build a visual description from card data for injecting into video prompts.
 * Extracts appearance-related details from the character description.
 */
function buildVisualSummary(card) {
    const parts = [];
    if (card.name) parts.push(`Character name: ${card.name}`);
    if (card.description) parts.push(`Description: ${card.description}`);
    if (card.personality) parts.push(`Personality: ${card.personality}`);
    if (card.scenario) parts.push(`Scenario/Setting: ${card.scenario}`);
    return parts.join('\n\n');
}

module.exports = { parseCardPng, normalizeCard, buildVisualSummary };
