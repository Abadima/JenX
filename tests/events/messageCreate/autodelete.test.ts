import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    handleAutoDelete,
    type AutoDeleteMessage,
} from "../../../src/events/messageCreate/autodelete.js";

const BOT_ID = "bot";

const store = {
    has: (guildId: string, channelId: string) => guildId === "g1" && channelId === "c1",
};

function fakeMessage(
    overrides: Partial<AutoDeleteMessage> = {},
): AutoDeleteMessage & { deleted: number } {
    const message = {
        id: "m1",
        guildId: "g1",
        channelId: "c1",
        author: { id: "user" },
        deleted: 0,
        delete() {
            message.deleted += 1;

            return Promise.resolve();
        },
        ...overrides,
    };

    return message;
}

describe("handleAutoDelete", () => {
    it("deletes a message in a configured channel", async () => {
        const message = fakeMessage();

        assert.equal(await handleAutoDelete(message, BOT_ID, store), true);
        assert.equal(message.deleted, 1);
    });

    it("deletes messages from admins, bots and webhooks too", async () => {
        for (const id of ["admin", "other-bot", "webhook"]) {
            const message = fakeMessage({ author: { id } });

            assert.equal(await handleAutoDelete(message, BOT_ID, store), true);
            assert.equal(message.deleted, 1);
        }
    });

    it("ignores other channels, other guilds and DMs", async () => {
        for (const overrides of [{ channelId: "c2" }, { guildId: "g2" }, { guildId: null }]) {
            const message = fakeMessage(overrides);

            assert.equal(await handleAutoDelete(message, BOT_ID, store), false);
            assert.equal(message.deleted, 0);
        }
    });

    it("never deletes the bot's own messages", async () => {
        const message = fakeMessage({ author: { id: BOT_ID } });

        assert.equal(await handleAutoDelete(message, BOT_ID, store), false);
        assert.equal(message.deleted, 0);
    });

    it("treats an already-deleted message as handled", async () => {
        const message = fakeMessage({
            delete: () =>
                Promise.reject(Object.assign(new Error("Unknown Message"), { code: 10008 })),
        });

        assert.equal(await handleAutoDelete(message, BOT_ID, store), true);
    });

    it("reports other failures with the channel", async () => {
        const message = fakeMessage({
            delete: () =>
                Promise.reject(Object.assign(new Error("Missing Permissions"), { code: 50013 })),
        });

        await assert.rejects(
            handleAutoDelete(message, BOT_ID, store),
            /channel c1: Missing Permissions/,
        );
    });
});
