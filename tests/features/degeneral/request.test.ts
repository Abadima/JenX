import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    DEGENERAL_REQUEST_CONFIG,
    degeneralRequestMatcher,
    matchDegeneralRequest,
} from "../../../src/features/degeneral/request.js";
import { matchAnimeXLinks } from "../../../src/features/message-assistant/matcher.js";
import { isPlausibleTypo } from "../../../src/features/message-assistant/typo.js";
import { POSITIVE_EXAMPLES as ANIMEX_POSITIVE } from "../../fixtures/animex-links.js";
import { NEGATIVE_EXAMPLES, POSITIVE_EXAMPLES } from "../../fixtures/degeneral-requests.js";

const { threshold, length, weights, typos } = DEGENERAL_REQUEST_CONFIG;
const bare = weights.topic + weights.intent;
const ask = (text: string) => matchDegeneralRequest(text).matched;
const { repairOptions } = degeneralRequestMatcher;

describe("examples", () => {
    for (const text of POSITIVE_EXAMPLES) {
        it(`prompts: ${text}`, () => assert.equal(ask(text), true));
    }

    for (const text of NEGATIVE_EXAMPLES) {
        it(`silent: ${text.slice(0, 70)}`, () => assert.equal(ask(text), false));
    }
});

describe("configuration", () => {
    it("lets a name inside an ask pass but no single signal", () => {
        assert.ok(bare >= threshold);
        assert.ok(weights.topic < threshold && weights.intent < threshold);
        assert.equal(matchDegeneralRequest("how do i get into degeneral").confidence >= bare, true);
    });

    it("keeps the word cap where scoring can still say yes", () => {
        assert.ok(length.maxWords <= length.freeWords + (100 - threshold) / length.penaltyPerWord);
    });

    it("keeps the typo lists consistent", () => {
        for (const target of typos.targets) {
            assert.ok(typos.segments.includes(target), target);
        }

        for (const word of typos.guard) {
            assert.deepEqual(repairOptions(word), [], word);
            assert.notEqual(repairOptions(word, true).length, 0, `stale: ${word}`);
        }
    });
});

describe("what counts as an ask", () => {
    it("treats the name as an ask only when it is the whole message", () => {
        for (const text of [
            "degeneral",
            "degen?",
            "hey degen",
            "degeneral channel?",
            "de general",
        ]) {
            assert.equal(ask(text), true, text);
        }

        for (const text of [
            "lol degen",
            "wow degen",
            "degen memes",
            "what a degen",
            "i love degeneral",
        ]) {
            assert.equal(ask(text), false, text);
        }
    });

    it("needs the name to be the goal, not a modifier or the object of another action", () => {
        assert.equal(ask("where did degeneral go"), true);
        assert.equal(ask("wanna see the degeneral memes"), false);
        assert.equal(ask("put degeneral on the list"), false);
    });

    it("lets a clause end at 'but' and 'and'", () => {
        assert.equal(ask("degeneral is fun but where did the gc go"), false);
        assert.equal(ask("lol that was funny and where did degeneral go"), true);
    });

    it("ignores stray punctuation inside a contraction", () => {
        for (const text of [
            "can;'t see degen",
            "can,t see degen",
            "can.t see degen",
            "can t see degen",
            "i don;'t see degen",
        ]) {
            assert.equal(ask(text), true, text);
        }

        assert.equal(ask("i can;'t believe degen"), false);
    });

    it("accepts every spelling of the name", () => {
        for (const name of [
            "degeneral",
            "degenral",
            "degenerel",
            "degeneal",
            "de general",
            "degen general",
            "degen",
        ]) {
            assert.equal(ask(`where did ${name} go`), true, name);
        }
    });

    it("ignores mentions, links and emoji around the ask", () => {
        assert.equal(ask("<@123> where did degeneral go <:pog:456>"), true);
        assert.equal(ask("https://example.com where did degeneral go"), true);
    });
});

describe("message length", () => {
    const pad = (base: string, total: number) =>
        base + " thanks".repeat(Math.max(0, total - base.split(" ").length));
    const limit = length.freeWords + (100 - threshold) / length.penaltyPerWord;

    it("ignores messages over the cap, however clear the ask", () => {
        assert.equal(ask(pad("where did degeneral go", length.maxWords)), true);
        assert.equal(ask(pad("where did degeneral go", length.maxWords + 1)), false);
    });

    it("needs more evidence as a message gets longer", () => {
        assert.ok(limit >= length.maxWords);
        assert.ok(
            matchDegeneralRequest(pad("where did degeneral go", length.maxWords)).confidence <
                matchDegeneralRequest("where did degeneral go").confidence,
        );
    });
});

describe("typos", () => {
    it("repairs the question words and the name", () => {
        for (const [typed, intended] of [
            ["wher", "where"],
            ["wjere", "where"],
            ["wehre", "where"],
            ["wat", "what"],
            ["degenral", "degeneral"],
            ["degeneal", "degeneral"],
            ["acess", "access"],
            ["degn", "degen"],
            ["dgen", "degen"],
            ["degne", "degen"],
        ] as const) {
            assert.ok(repairOptions(typed).includes(intended), `${typed} -> ${intended}`);
        }
    });

    it("charges for each repair the ask relies on", () => {
        const clean = matchDegeneralRequest("where is degeneral").confidence;

        assert.equal(matchDegeneralRequest("wher is degeneral").confidence, clean - typos.penalty);
        assert.equal(
            matchDegeneralRequest("wher is degenal").confidence <= clean - typos.penalty,
            true,
        );
    });

    it("gives up on a clause that needs more than maxFixes repairs", () => {
        assert.equal(typos.maxFixes, 2);
        assert.equal(ask("wjat is degenral"), true);
        assert.equal(ask("wjat wjat is degenral"), false);
    });

    it("leaves real words alone", () => {
        for (const word of ["general", "degenerate", "where", "what", "access", "regen", "gen"]) {
            assert.deepEqual(repairOptions(word), [], word);
        }
    });

    it("only treats a slip of the fingers as a typo of the name", () => {
        assert.equal(isPlausibleTypo("degenral", "degeneral"), true);
        assert.equal(isPlausibleTypo("general", "degeneral"), false);
    });
});

describe("two matchers, one message", () => {
    it("never prompts for Degeneral on a link request", () => {
        for (const text of ANIMEX_POSITIVE) {
            assert.equal(ask(text), false, text);
        }
    });

    it("never sends links on a Degeneral ask", () => {
        for (const text of POSITIVE_EXAMPLES) {
            assert.equal(matchAnimeXLinks(text).matched, false, text);
        }
    });
});
