import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { handleUwu, type UwuMessage } from "../../../src/events/messageCreate/uwu.js";
import type { UwuDelivery } from "../../../src/features/uwu/delivery.js";
import { UwuLocks } from "../../../src/features/uwu/locks.js";

const profile = { name: "Ana", avatarUrl: "https://cdn/a.png" };

function setup(overrides: Partial<UwuMessage> = {}, { locked = true } = {}) {
    const events: string[] = [];
    const posts: any[] = [];
    const locks = new UwuLocks();

    if (locked) locks.start("g1", "u1", profile, 60_000);

    const delivery: UwuDelivery = {
        post: async (_guild, target, as, content) => {
            events.push("post");
            posts.push({ target, as, content });
        },
    };
    const message: UwuMessage = {
        content: "hello",
        guildId: "g1",
        channelId: "c1",
        channel: { isThread: () => false },
        author: { id: "u1" },
        guild: { id: "g1" } as never,
        attachments: { size: 0 },
        stickers: { size: 0 },
        embeds: [],
        delete: async () => void events.push("delete"),
        ...overrides,
    };

    return { message, locks, delivery, events, posts };
}

describe("handleUwu", () => {
    it("reposts a locked person's message as uwu, then deletes the original", async () => {
        const { message, locks, delivery, events, posts } = setup();

        assert.equal(await handleUwu(message, locks, delivery), true);
        assert.deepEqual(events, ["post", "delete"]);
        assert.equal(posts.length, 1);
        assert.deepEqual(posts[0].target, { channelId: "c1" });
        assert.deepEqual(posts[0].as, { username: "Ana", avatarURL: "https://cdn/a.png" });
        assert.match(posts[0].content, /wo.* uwu$/);
    });

    it("leaves everyone else alone", async () => {
        const { message, locks, delivery, events } = setup({ author: { id: "u2" } });

        assert.equal(await handleUwu(message, locks, delivery), false);
        assert.deepEqual(events, []);
    });

    it("leaves a lock alone once it has expired", async () => {
        const { message, delivery } = setup();
        const locks = new UwuLocks();

        locks.start("g1", "u1", profile, 1, Date.now() - 1_000);

        assert.equal(await handleUwu(message, locks, delivery), false);
    });

    it("ignores direct messages", async () => {
        const { message, locks, delivery, events } = setup({ guildId: null, guild: null });

        assert.equal(await handleUwu(message, locks, delivery), false);
        assert.deepEqual(events, []);
    });

    it("does nothing at all while nobody is locked", async () => {
        const { message, locks, delivery, events } = setup({}, { locked: false });

        assert.equal(await handleUwu(message, locks, delivery), false);
        assert.deepEqual(events, []);
    });

    it("leaves messages it cannot carry over: attachments, stickers, embeds, no text", async () => {
        for (const overrides of [
            { attachments: { size: 1 } },
            { stickers: { size: 1 } },
            { embeds: [{}] },
            { content: "" },
        ]) {
            const { message, locks, delivery, events } = setup(overrides);

            assert.equal(await handleUwu(message, locks, delivery), false);
            assert.deepEqual(events, []);
        }
    });

    it("leaves a message alone when the uwu version would not fit", async () => {
        const { message, locks, delivery, events } = setup({ content: "l".repeat(1_999) });

        assert.equal(await handleUwu(message, locks, delivery), false);
        assert.deepEqual(events, []);
    });

    it("posts a thread's message through the thread's parent", async () => {
        const { message, locks, delivery, posts } = setup({
            channelId: "thread-1",
            channel: { isThread: () => true, parentId: "parent-1" },
        });

        await handleUwu(message, locks, delivery);

        assert.deepEqual(posts[0].target, { channelId: "parent-1", threadId: "thread-1" });
    });

    it("keeps the original when the repost fails, so nothing is lost", async () => {
        const { message, locks, events } = setup();
        const failing: UwuDelivery = {
            post: async () => {
                throw new Error("no webhook");
            },
        };

        await assert.rejects(handleUwu(message, locks, failing));
        assert.deepEqual(events, []);
    });

    it("does not mind the original already being gone", async () => {
        const { message, locks, delivery } = setup({
            delete: async () => {
                throw Object.assign(new Error("Unknown Message"), { code: 10008 });
            },
        });

        assert.equal(await handleUwu(message, locks, delivery), true);
    });
});
