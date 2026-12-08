import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { uwuify } from "../../../src/features/uwu/uwuify.js";

// The randomness is injectable: none of it fires, only the extra faces, or all of it.
const quiet = () => 0.99;
const half = () => 0.3;
const always = () => 0;

describe("uwuify", () => {
    describe("the words", () => {
        it("turns hello into hewwo uwu", () => {
            assert.equal(uwuify("hello", quiet), "hewwo uwu");
        });

        it("softens r and l, keeping capitals", () => {
            assert.equal(uwuify("Hello world", quiet), "Hewwo wowwd uwu");
            assert.equal(uwuify("RIVER", quiet), "WIVEW uwu");
        });

        it("adds a y after n before a vowel", () => {
            assert.equal(uwuify("no thanks", quiet), "nyo thanks uwu");
            assert.equal(uwuify("Nice", quiet), "Nyice uwu");
        });

        it("turns love into wuv", () => {
            assert.equal(uwuify("I love you", quiet), "I wuv you uwu");
            assert.equal(uwuify("lovely", quiet), "wuvwy uwu");
        });
    });

    describe("owo is wide-eyed, uwu is content", () => {
        it("uses owo for questions and surprise", () => {
            assert.equal(uwuify("what is this?", quiet), "what is this? owo");
            assert.equal(uwuify("really?!", quiet), "weawwy?! owo");
            assert.equal(uwuify("wow!", quiet), "wow! owo");
            assert.equal(uwuify("omg", quiet), "omg owo");
            assert.equal(uwuify("why is it here", quiet), "why is it hewe owo");
        });

        it("uses uwu for everything warm or ordinary", () => {
            assert.equal(uwuify("thanks!", quiet), "thanks! uwu");
            assert.equal(uwuify("good night", quiet), "good nyight uwu");
        });

        it("lets the last sentence decide the closing face", () => {
            assert.equal(uwuify("hello. what?", quiet), "hewwo. what? owo");
            assert.equal(uwuify("what? hello.", quiet), "what? hewwo. uwu");
        });

        it("may add a face after an earlier question or exclamation, never after a plain sentence", () => {
            assert.equal(uwuify("wow! hello.", quiet), "wow! hewwo. uwu");
            assert.equal(uwuify("wow! hello.", half), "wow! owo hewwo. uwu");
            assert.equal(uwuify("hello. bye.", half), "hewwo. bye. uwu");
        });
    });

    describe("the flourishes", () => {
        it("stutters words and opens with an action that fits the mood", () => {
            assert.equal(uwuify("hello there", always), "*wiggles* h-hewwo t-thewe uwu");
            assert.equal(uwuify("what is this?", always), "*tilts head* w-what is t-this? owo");
        });

        it("never stutters more than three words", () => {
            const out = uwuify("one two three four five", always);

            assert.equal(out.match(/[a-z]-[a-z]/gi)?.length, 3);
        });

        it("keeps short messages plain: no action under three words, no stutter under three letters", () => {
            assert.equal(uwuify("hi", always), "hi uwu");
        });

        it("leaves mentions, emoji, links and code alone, even when stuttering", () => {
            const kept = [
                "<@123>",
                "<@!123>",
                "<@&456>",
                "<#789>",
                "<:real:123456>",
                "<a:rolling:123456>",
                "https://example.com/real?q=1",
                "`real code`",
                "```\nreal\nblock\n```",
                "@everyone",
                "@here",
            ];

            for (const text of kept) {
                for (const rand of [quiet, always]) {
                    assert.ok(uwuify(`hello ${text} world`, rand).includes(text), text);
                }
            }
        });

        it("does not turn a link or mention into a sentence end", () => {
            assert.equal(
                uwuify("see https://example.com/a.b now", quiet),
                "see https://example.com/a.b nyow uwu",
            );
        });
    });

    it("gives the same answer for the same message, and always ends with a face", () => {
        for (const text of [
            "hello",
            "what is this? really!",
            "good morning everyone, how are you",
        ]) {
            assert.equal(uwuify(text), uwuify(text));
            assert.match(uwuify(text), /(uwu|owo)$/);
        }
    });

    it("keeps line breaks and ends with the face once", () => {
        assert.equal(uwuify("a\nb\n", quiet), "a\nb uwu");
    });

    it("leaves empty and blank messages as they are", () => {
        assert.equal(uwuify(""), "");
        assert.equal(uwuify("  \n"), "  \n");
    });
});
