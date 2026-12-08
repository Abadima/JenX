/** Mentions, emoji, links, code and the mass pings: left exactly as written. */
const KEPT =
    /(```[\s\S]*?```|`[^`\n]*`|<(?:@[!&]?|#)\d+>|<a?:\w+:\d+>|https?:\/\/\S+|@everyone|@here)/g;

/**
 * owo is the wide-eyed face: surprise, curiosity, delight. uwu is the content
 * one: warm, soft, happy. A question or a surprised word gets owo; the rest uwu.
 */
const SURPRISED =
    /\?|\b(?:wow|whoa|woah|omg|ooh+|oh|huh|wait|really|seriously|no way|look|what|wha+t?|hm+|ah+|eh|why|how|who|where)\b/i;

const ACTIONS = {
    owo: ["*tilts head*", "*perks up*", "*blinks*"],
    uwu: ["*wiggles*", "*blushes*", "*smiles softly*"],
} as const;

type Face = keyof typeof ACTIONS;

const faceFor = (sentence: string): Face => (SURPRISED.test(sentence) ? "owo" : "uwu");

const soften = (text: string): string =>
    text
        .replace(/\b([lL])ove/g, "$1uv")
        .replace(/[rl]/g, "w")
        .replace(/[RL]/g, "W")
        .replace(/([nN])([aeiouAEIOU])/g, "$1y$2");

/** The same message always gets the same flourishes: a seeded generator, not Math.random. */
function seeded(text: string): () => number {
    let hash = 2166136261;

    for (const character of text) hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619);

    let state = hash >>> 0;

    return () => {
        state = (state + 0x6d2b79f5) >>> 0;

        let mixed = Math.imul(state ^ (state >>> 15), state | 1);

        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);

        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * "hello" -> "hewwo uwu". Sentences end in a face by mood, words sometimes
 * stutter ("h-hewwo") and a message sometimes opens with an action. `rand`
 * decides the flourishes; blank text comes back unchanged.
 */
export function uwuify(text: string, rand: () => number = seeded(text)): string {
    if (!text.trim()) return text;

    const kept: string[] = [];
    const masked = text.replace(KEPT, (piece) => `${kept.push(piece) - 1}`);
    // Sentences sit at the even indexes, the whitespace between them at the odd ones.
    const parts = masked.trimEnd().split(/(?<=[.!?])(\s+)/);
    const last = parts.length - 1;
    let stutters = 0;

    const body = parts
        .map((part, index) => {
            if (index % 2) return part;

            let sentence = soften(part).replace(
                /\b([A-Za-z])([A-Za-z]{2,})\b/g,
                (word, first, rest) =>
                    stutters < 3 && rand() < 0.12
                        ? (stutters++, `${first}-${first.toLowerCase()}${rest}`)
                        : word,
            );

            if (index === last || (/[!?]$/.test(part) && rand() < 0.5)) {
                sentence += ` ${faceFor(part)}`;
            }

            return sentence;
        })
        .join("");

    const options = ACTIONS[faceFor(parts[last]!)];
    const opening =
        body.split(/\s+/).length >= 3 && rand() < 0.15
            ? `${options[Math.floor(rand() * options.length)]} `
            : "";

    return `${opening}${body}`.replace(/(\d+)/g, (_, index) => kept[Number(index)]!);
}
