import {
    createMatcher,
    normalize,
    type MatchResult,
    type MatcherConfig,
} from "../message-assistant/engine.js";
import {
    ADJECTIVE,
    CLAUSE_BREAKERS,
    DETERMINER,
    LEAD,
    LEAD_WORDS,
    OBJECT_PRONOUN,
    POLITE,
    TRAIL,
    TYPO_GUARD,
    TYPO_SHORTHAND,
    words,
} from "../message-assistant/grammar.js";
import { isPlausibleTypo } from "../message-assistant/typo.js";

/**
 * Detecting someone who is *asking for* Degeneral ("where did degeneral go",
 * "how do i get into degeneral"), as opposed to merely mentioning it, with the
 * same engine as the AnimeX link assistant. The engine and the request grammar
 * are shared; this file holds what is specific to Degeneral: its spellings and
 * the shapes an ask takes.
 *
 * Patterns run against one canonical clause (lowercase, apostrophes removed,
 * punctuation turned into spaces, plurals of `pluralNouns` reduced to
 * singular) and never use the `g` flag; see `message-assistant/config.ts`.
 */

/** Accepted spellings and near-typos of the name; "degen" is what people usually say. */
const NAMES = [
    "degeneral",
    "degenral",
    "degenerel",
    "degeneal",
    "degenerall",
    "de general",
    "degen general",
    "degen",
] as const;

const NAME = NAMES.join("|");

/** Words that can follow the name: "degeneral channel", "degeneral role". */
const CHANNEL_NOUN = "channel|chat|gc|vc|role|access|server|room|section|category";

/** The name, with an optional noun after it: "degeneral", "degeneral channel". */
const NAMED = String.raw`(?:${NAME})(?:\s+(?:${CHANNEL_NOUN}))?\b`;

/**
 * What may follow the name when it is the *goal* of an ask. Anything else
 * ("degeneral memes", "degeneral on the list", "degeneral under control")
 * makes it a modifier or the object of another action, not a place to get to.
 */
const AFTER =
    "go|goes|went|gone|going|disappear|disappeared|vanish|vanished|anymore|pls|plz|please|thanks|thx|ty|again|here|rn|now|asap|yet|still|lol|lmao|tho|though|btw|back|guys|chat|fam|bro|man|dude|yesterday|today|tonight|lately|recently|earlier|suddenly|for|about|even|anyway|or|is|are|at|anywhere|somewhere|located|exist|exists|available";

const DESTINATION = String.raw`${NAMED}(?=$|\s+(?:${AFTER})\b)`;

/** The only words allowed between an ask and the name. */
const FILLER = `(?:${OBJECT_PRONOUN}|${DETERMINER}|${ADJECTIVE}|${CHANNEL_NOUN})`;
const FILL = String.raw`(?:${FILLER}\s+){0,5}`;

/** "access to", "a role for": what you ask for in order to get in. */
const GATE = String.raw`(?:(?:access|entry|permission|permissions|perms|role|the role|a role)\s+(?:to|for|in|into)\s+)?`;

/** "add me to degeneral", "let me in degeneral". */
const CONNECT = String.raw`(?:(?:in|into|to|for|back in|back into|back to)\s+)?`;

/** What follows an ask: filler, an optional gate and connector, then the name. */
const TAIL = `${FILL}${GATE}${CONNECT}${FILL}${DESTINATION}`;

/** How a "x is gone" complaint may end. */
const GONE_TRAIL = String.raw`(?:\s+(?:pls|plz|please|thanks|thx|ty|again|here|rn|now|asap|lol|lmao|wtf|tf|guys|chat|fam|bro|man|dude|help|anymore|today|tonight|yesterday|suddenly))*$`;

/** "talk in degen": using the channel is asking to get into it. */
const ACTIVITY =
    "talk|chat|speak|type|post|write|message|text|participate|hang out|hangout|send messages|send a message";
const TALK_IN = String.raw`(?:${ACTIVITY})\s+in`;

const QUESTION_WORD = "what|whats|where|wheres|which";
const SWEARING = String.raw`(?:\s+(?:tf|the fuck|the hell|the heck))?`;
const GETTING_IN =
    "get to|go to|go for|get into|get in|get back into|get back in|get|join|enter|access|open|reach|visit|find|see|unlock|be in|be allowed in|be able to see|(?:get to |be able to |be allowed to )?(?:talk|chat|speak|type|post|write|message|text|participate|hang out|hangout|send messages|send a message) in";
const SOMEONE = "i|we|you|u|one|someone|anyone|ppl|people|yall";

/** Words the frames spell out; the typo repair leaves them alone. */
const FRAME_WORDS =
    "is|are|was|were|s|did|does|do|has|have|happened|can|could|should|would|will|may|might|to|else|tf|the|fuck|hell|heck|i|im|we|you|u|one|someone|anyone|anybody|somebody|ppl|people|yall|ya|get|go|find|see|open|reach|visit|join|enter|unlock|be|in|into|back|how|what|whats|where|wheres|which|need|want|wanna|looking|look|searching|trying|for|know|got|give|gimme|add|let|invite|grant|put|hand|lost|lose|missing|cant|cannot|couldnt|dont|longer|no|gone|deleted|removed|disappeared|vanished|closed|hidden|locked|archived|entry|perms|permission|permissions|channel|chat|gc|vc|role|server|room|section|category|access|tryna|with|of|from|on|again|here|rn|now|asap|go|going|went|view|seem|seeing|not|nt|isnt|unable|show|showing|visible|appear|talk|speak|type|post|write|message|text|participate|hang|hangout|out|send|messages|allowed|able|supposed|permitted|why|take|possible|ok|okay|open|private|real|thing|available|restricted|up|invite|work|did|people|ppl|everyone|others|guys";

const TYPO_TARGETS = words("what whats where wheres which give please access degeneral degen");

/** Real words a repair would turn into the name ("regen" is a slip of "degen"). */
const EXTRA_GUARD = ["regen"];

export const DEGENERAL_REQUEST_CONFIG: MatcherConfig<never> = {
    enabled: true,
    threshold: 80,
    // A name inside an ask is 90, the same bar as the link assistant; the name
    // itself adds 10. There are no sections.
    weights: { topic: 40, intent: 50, name: 10, section: 0 },
    length: { maxWords: 30, freeWords: 20, penaltyPerWord: 1 },
    pluralNouns: ["channel", "role"],
    clauseBreakers: CLAUSE_BREAKERS,
    typos: {
        penalty: 3,
        maxFixes: 2,
        targets: TYPO_TARGETS,
        shorthand: { ...TYPO_SHORTHAND, cnt: "cant" },
        // Real words a repair would rewrite, taken from the shared list: only
        // those that are a slip of one of this topic's own targets matter.
        guard: [
            ...TYPO_GUARD.filter((word) =>
                TYPO_TARGETS.some((target) => isPlausibleTypo(word, target)),
            ),
            ...EXTRA_GUARD,
        ],
        known: [
            ...new Set(
                [
                    LEAD_WORDS,
                    DETERMINER,
                    OBJECT_PRONOUN,
                    ADJECTIVE,
                    POLITE,
                    FRAME_WORDS,
                    CHANNEL_NOUN,
                    QUESTION_WORD,
                ]
                    .join("|")
                    .split(/[|\s]+/),
            ),
        ],
        segments: words(
            "what whats where wheres which is are was were did the a an this that your me us it can you to for degeneral degen access channel role please pls plz give get into go find",
        ),
    },
    keywords: NAMES,
    topicPatterns: [],
    names: NAMES,
    patterns: [
        // "where did degeneral go", "whats the degeneral channel", "what happened to degeneral"
        new RegExp(
            String.raw`^${LEAD}(?:${QUESTION_WORD})${SWEARING}(?:\s+(?:is|are|was|were|s|did|does|do|has|have|happened to|happened with))?\s+${FILL}${DESTINATION}`,
        ),
        // "where can i find degeneral", "where do i get access to degeneral"
        new RegExp(
            String.raw`^${LEAD}where\s+(?:can|could|should|do|does|would|will|to|else|tf)\s+(?:(?:${SOMEONE})\s+)?(?:${GETTING_IN})\s+${TAIL}`,
        ),
        // "how do i get into degeneral"; not "how do i use degeneral" or "how do i get out of it".
        new RegExp(
            String.raw`^${LEAD}how\s+(?:can|could|should|do|does|did|would|will|to)\s+(?:(?:i|we|you|u|one|people|ppl|everyone|yall|others)(?:\s+guys)?\s+)?(?:${GETTING_IN})\s+${TAIL}`,
        ),
        // "give me degeneral", "add me to degeneral", "let me in degeneral"
        new RegExp(
            String.raw`^${LEAD}(?:give|gimme|add|let|invite|unlock|grant|put|open|hand)\s+${TAIL}`,
        ),
        // "i need access to degeneral", "i wanna join degeneral", "looking for degeneral"
        new RegExp(
            String.raw`^${LEAD}(?:(?:i|im|we|someone)\s+)?(?:(?:need|want)(?:\s+to\s+(?:${GETTING_IN}))?|wanna\s+(?:${GETTING_IN})|(?:tryna|trying to)\s+(?:${GETTING_IN})|looking for|look for|searching for)\s+${TAIL}`,
        ),
        // "can i get degeneral", "can someone add me to degeneral", "anyone know where degeneral went"
        new RegExp(
            String.raw`^${LEAD}(?:(?:do|does|did)\s+(?:you|u|ya|anyone|anybody|someone|somebody)\s+(?:guys\s+)?|(?:can|could|may|might)\s+(?:i|we)\s+|(?:anyone|anybody|someone|somebody)\s+)(?:have|got|get|know|add|let|give|invite|unlock|open)\s+(?:(?:where|what)\s+(?:is\s+|s\s+|did\s+|happened to\s+)?|how\s+(?:to|i\s+can|can\s+i|do\s+i)\s+(?:${GETTING_IN})\s+)?${TAIL}`,
        ),
        // "i cant see degeneral", "i lost access to degeneral"
        new RegExp(
            String.raw`^${LEAD}(?:(?:i|we|im)\s+)?(?:(?:cant|cannot|couldnt|dont|do not|can not|not able to|unable to|(?:am|are)\s+(?:not able|unable) to)\s+(?:(?:be\s+)?able\s+to\s+|seem\s+to\s+)?(?:see|view|find|access|get into|get in|get to|open|reach|join|enter|${TALK_IN})|(?:am\s+)?not\s+seeing|lost|lose|missing|(?:have\s+)?no\s+(?:access|entry|perms|permissions?|role)\s+(?:to|for|in|into)|(?:no longer|dont)\s+have)\s+${TAIL}`,
        ),
        // "can i talk in degen", "am i allowed in degen", "can we join degeneral"
        new RegExp(
            String.raw`^${LEAD}(?:(?:can|could|may|might)\s+(?:i|we)\s+(?:be\s+able\s+to\s+)?(?:${GETTING_IN})\s+|(?:am|are)\s+(?:i|we)\s+(?:allowed|able|supposed|permitted)\s+(?:(?:to\s+)?(?:${GETTING_IN})\s+)?)${TAIL}`,
        ),
        // "why cant i talk in degen", "why dont i have access to degen", "why am i not in degeneral"
        new RegExp(
            String.raw`^${LEAD}why\s+(?:(?:cant|cannot|couldnt)\s+(?:i|we)\s+(?:${GETTING_IN})\s+|(?:dont|cant)\s+(?:i|we)\s+have\s+|(?:am|are)\s+(?:i|we)\s+(?:not|nt)\s+(?:(?:able\s+to\s+)?(?:${GETTING_IN})\s+)?)${TAIL}`,
        ),
        // "why is degeneral locked"
        new RegExp(
            String.raw`^${LEAD}why\s+(?:is|are|was)\s+(?:(?:${DETERMINER})\s+)?${NAMED}\s+(?:(?:so|still|now)\s+)?(?:locked|hidden|closed|private|gone|missing|archived|restricted|deleted|removed)${GONE_TRAIL}`,
        ),
        // "is there a degen channel", "is there a way to get into degen", "is it possible to get into degeneral"
        new RegExp(
            String.raw`^${LEAD}(?:is|are)\s+(?:there\s+(?:(?:a|an|any)\s+)?(?:way\s+to\s+(?:${GETTING_IN})\s+)?|it\s+(?:possible|allowed|ok|okay)\s+to\s+(?:${GETTING_IN})\s+)${TAIL}`,
        ),
        // "is degen open", "is degeneral still a thing"
        new RegExp(
            String.raw`^${LEAD}(?:is|are)\s+(?:(?:${DETERMINER})\s+)?${NAMED}\s+(?:still\s+)?(?:open|closed|locked|private|real|a\s+thing|a\s+channel|there|available|restricted|hidden|up|invite\s+only)${GONE_TRAIL}`,
        ),
        // "what do i need to do to get into degen", "what does it take to join degeneral"
        new RegExp(
            String.raw`^${LEAD}what\s+(?:(?:do|should|must|can)\s+(?:i|we)\s+(?:(?:need|have|got)\s+to\s+|gotta\s+)?do|does\s+it\s+take)\s+(?:to|in\s+order\s+to)\s+(?:${GETTING_IN})\s+${TAIL}`,
        ),
        // "how does degen work"
        new RegExp(
            String.raw`^${LEAD}how\s+(?:does|do)\s+(?:(?:${DETERMINER})\s+)?${NAMED}\s+work${TRAIL}`,
        ),
        // "degen isnt showing", "degeneral not showing up for me"
        new RegExp(
            String.raw`^${LEAD}(?:(?:${DETERMINER})\s+)?${NAMED}\s+(?:(?:is|was)\s+)?(?:not|nt|isnt|doesnt|does not|wont|dont)\s+(?:show(?:ing)?(?:\s+up)?|visible|appear(?:ing)?|there|available)(?:\s+for\s+(?:me|us))?${GONE_TRAIL}`,
        ),
        // "degeneral is gone", "the degeneral channel got deleted"; not "degeneral has gone insane".
        new RegExp(
            String.raw`^${LEAD}(?:(?:${DETERMINER})\s+)?${NAMED}\s+(?:(?:is|got|has|was|seems|seems to be|just)\s+)*(?:gone|missing|deleted|removed|disappeared|vanished|closed|hidden|locked|archived)${GONE_TRAIL}`,
        ),
        // "degeneral pls"
        new RegExp(
            String.raw`^${LEAD}(?:(?:${DETERMINER})\s+)?${DESTINATION}\s+(?:${POLITE})${TRAIL}`,
        ),
        // "pls degeneral", "pls degeneral access"
        new RegExp(
            String.raw`^(?:(?:${POLITE})\s+)+(?:(?:${DETERMINER})\s+)?${DESTINATION}${TRAIL}`,
        ),
        // "degeneral access", "degeneral role pls".
        new RegExp(
            String.raw`^${LEAD}(?:(?:${DETERMINER})\s+)?(?:${NAME})\s+(?:access|role|invite|perms|permissions|entry)${TRAIL}`,
        ),
    ],
    // "i want degeneral to be less toxic" and "give degeneral a break" need no
    // doubt or veto: the name is followed by a word `AFTER` does not allow.
    doubts: [],
    clauseVetoes: [
        // "what a degen", "whats a degen": about the word, not the channel.
        new RegExp(String.raw`\b(?:what|whats)(?:\s+(?:is|are))?\s+(?:a|an)\b`),
        // "what the degen is going on": an exclamation; "what the hell is degen" is still an ask.
        new RegExp(String.raw`\bwhat\s+the\s+(?!(?:fuck|hell|heck)\b)`),
    ],
    negativePatterns: [],
    sections: {},
};

export const degeneralRequestMatcher = createMatcher(DEGENERAL_REQUEST_CONFIG);

/**
 * The name as the whole message ("degen", "degeneral?", "hey degen"): someone
 * looking for it. A frame sees one clause, so this checks the whole message;
 * "lol degen" and "wheres the party, degeneral?" are not it.
 */
const BARE_NAME = new RegExp(
    String.raw`^(?:(?:hey|hi|hello|yo|sup|pls|plz|please|sorry|excuse me)\s+)*(?:(?:${DETERMINER})\s+)?${NAMED}(?:\s+(?:pls|plz|please|thanks|thx|ty))*$`,
);

/** "can;'t", "can,t", "can t": a slip inside a contraction would otherwise end the clause. */
const SPLIT_CONTRACTION =
    /\b(can|don|doesn|didn|couldn|wouldn|isn|aren|wasn|won|haven|hasn)(?:[;:.,]+['’`]?|\s['’`]?|['’`])t\b/gi;

/** Is this message someone asking how to get into Degeneral? */
export function matchDegeneralRequest(raw: string): MatchResult {
    const text = raw.replace(SPLIT_CONTRACTION, "$1't");

    if (text.length <= 60 && BARE_NAME.test(normalize(text))) {
        return { matched: true, confidence: 100 };
    }

    return degeneralRequestMatcher.match(text);
}
