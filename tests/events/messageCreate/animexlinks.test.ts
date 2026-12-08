import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    handleAnimeXLinks,
    type LinkRequestMessage,
} from "../../../src/events/messageCreate/animexlinks.js";

// The handler keeps one cooldown for the whole process, so each test uses its own channel.
let channel = 0;

function fakeMessage(content: string, reply?: LinkRequestMessage["reply"]) {
    const replies: any[] = [];
    const message: LinkRequestMessage = {
        content,
        channelId: `links-${channel++}`,
        author: { id: "u1", tag: "t" },
        reply: reply ?? (async (options) => void replies.push(options)),
    };

    return { message, replies };
}

describe("handleAnimeXLinks", () => {
    it("answers a link request with the embed", async () => {
        const { message, replies } = fakeMessage("whats the animex link");

        assert.equal(await handleAnimeXLinks(message), true);
        assert.equal(replies.length, 1);
        assert.equal(replies[0].embeds.length, 1);
    });

    it("still answers if the message is deleted first, which another handler may do", async () => {
        const { message, replies } = fakeMessage("whats the animex link");

        await handleAnimeXLinks(message);

        assert.equal(replies[0].failIfNotExists, false);
    });

    it("ignores messages that are not requests", async () => {
        const { message, replies } = fakeMessage("good morning");

        assert.equal(await handleAnimeXLinks(message), false);
        assert.equal(replies.length, 0);
    });

    it("answers a channel once per cooldown, and again once a failed reply is released", async () => {
        const first = fakeMessage("whats the animex link");
        const again = {
            ...fakeMessage("whats the animex link").message,
            channelId: first.message.channelId,
        };

        assert.equal(await handleAnimeXLinks(first.message), true);
        assert.equal(await handleAnimeXLinks(again), false);

        const failing = fakeMessage("whats the animex link", async () => {
            throw new Error("no permission");
        });

        await assert.rejects(handleAnimeXLinks(failing.message));
        assert.equal(
            await handleAnimeXLinks({
                ...fakeMessage("whats the animex link").message,
                channelId: failing.message.channelId,
            }),
            true,
        );
    });
});
