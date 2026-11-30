/**
 * Request grammar shared by every topic the matcher serves (the AnimeX link
 * assistant, the Degeneral access prompt): the closed-class words a request
 * is wrapped in, and the typo vocabulary for them. Topic-specific vocabulary
 * and frames stay in each topic's own config.
 *
 * Patterns built from these run against canonical clauses (see `config.ts`).
 */

export const words = (text: string) => text.trim().split(/\s+/);

export const POLITE = "pls|plz|please";

export const OBJECT_PRONOUN = "me|us|it|them";
export const DETERMINER = "the|a|an|that|this|those|these|your|ur|its|dat";
export const ADJECTIVE =
    "official|new|real|actual|latest|current|working|proper|correct|right|direct|updated|main|original";

export const LEAD_WORDS = [
    "hey|hi|hello|yo|ok|okay|um|uh|hmm|well|just|quick|sorry|lol|bro|bruh|dude|man|mate",
    "guys|everyone|everybody|folks|people|chat|fam|gang|team|mod|mods|admin",
    "new|here|excuse|me|question|q",
    "pls|plz|please|kindly|thanks|thx|ty",
    "anyone|anybody|someone|somebody|can|could|would|will|you|u|ya|yall|y all",
].join("|");

export const LEAD = String.raw`(?:(?:${LEAD_WORDS})\s+){0,6}`;

export const TRAIL = String.raw`(?:\s+(?:pls|plz|please|thanks|thx|ty|again|here|rn|now|asap))*$`;

/** Words that end a clause, so a request cannot reach across "but" or "if". */
export const CLAUSE_BREAKERS = words(
    "but so and because cuz bc cause then also btw anyway anyways however since while although though if when whenever until before after",
);

/** Slang and slips too short for the finger-slip test; repaired on purpose. */
export const TYPO_SHORTHAND: Readonly<Record<string, string>> = {
    te: "the",
    teh: "the",
    hte: "the",
    tje: "the",
    wat: "what",
    wht: "what",
    wut: "what",
    wha: "what",
    wats: "whats",
    whts: "whats",
    wuts: "whats",
    ths: "this",
    thsi: "this",
    tihs: "this",
    lnk: "link",
    snd: "send",
};

/** Generated, not hand-edited: `bun scripts/typo-guard.ts <word list>`. */
export const TYPO_GUARD = words(`
    amy aws crop dose drip droop ese five form fro gibe giver gives gte hare
    hats hive juts kink lease lino mani noe odes oink pink pleas pleased pleases
    pots rae sends sens shade shard shared sharer shares sire sited sits snare
    steam streak suite swatch thees weer wend whee whereas
`);
