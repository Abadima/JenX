import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    RelocatingWebhook,
    type WebhookLike,
    type WebhookProvider,
} from "../../../src/features/uwu/delivery.js";

const guild = (id = "g1") => ({ id }) as never;
const as = { username: "Ana", avatarURL: "https://cdn/a.png" };

function setup({ existing = false, sendDelayMs = 0 } = {}) {
    const log: string[] = [];
    const sent: any[] = [];
    const counts = { found: 0, created: 0 };
    const hooks: Record<string, WebhookLike & { channelId: string }> = {};

    const makeHook = (channelId: string): WebhookLike & { channelId: string } => {
        const hook = {
            channelId,
            edit: async ({ channel }: { channel: string }) => {
                log.push(`move:${channel}`);
                hook.channelId = channel;
            },
            send: async (options: any) => {
                if (sendDelayMs) await new Promise((resolve) => setTimeout(resolve, sendDelayMs));

                log.push(
                    `send:${hook.channelId}:${options.content}${options.threadId ? `:${options.threadId}` : ""}`,
                );
                sent.push(options);
            },
        };

        return hook;
    };

    const provider: WebhookProvider = {
        find: async (g) => {
            counts.found++;

            return existing ? (hooks[(g as any).id] ??= makeHook("c0")) : undefined;
        },
        create: async (g, channelId) => {
            counts.created++;

            return (hooks[(g as any).id] = makeHook(channelId));
        },
    };

    return { delivery: new RelocatingWebhook(provider), log, sent, counts };
}

describe("RelocatingWebhook", () => {
    it("creates the webhook in the first message's channel and reuses it", async () => {
        const { delivery, log, counts } = setup();

        await delivery.post(guild(), { channelId: "c1" }, as, "one");
        await delivery.post(guild(), { channelId: "c1" }, as, "two");

        assert.deepEqual(counts, { found: 1, created: 1 });
        assert.deepEqual(log, ["send:c1:one", "send:c1:two"]);
    });

    it("uses a webhook that already exists instead of creating one", async () => {
        const { delivery, log, counts } = setup({ existing: true });

        await delivery.post(guild(), { channelId: "c1" }, as, "one");

        assert.equal(counts.created, 0);
        assert.deepEqual(log, ["move:c1", "send:c1:one"]);
    });

    it("moves the webhook only when the channel changes", async () => {
        const { delivery, log } = setup();

        for (const channel of ["c1", "c1", "c2", "c2", "c1"]) {
            await delivery.post(guild(), { channelId: channel }, as, channel);
        }

        assert.deepEqual(
            log.filter((entry) => entry.startsWith("move")),
            ["move:c2", "move:c1"],
        );
    });

    it("posts in a thread through its parent channel", async () => {
        const { delivery, log } = setup();

        await delivery.post(guild(), { channelId: "parent", threadId: "t1" }, as, "hi");

        assert.deepEqual(log, ["send:parent:hi:t1"]);
    });

    it("speaks as the person and pings nobody", async () => {
        const { delivery, sent } = setup();

        await delivery.post(guild(), { channelId: "c1" }, as, "hi");

        assert.deepEqual(sent[0], {
            content: "hi",
            username: "Ana",
            avatarURL: "https://cdn/a.png",
            allowedMentions: { parse: [] },
        });
    });

    it("keeps posts in order, even across channels and slow sends", async () => {
        const { delivery, log } = setup({ sendDelayMs: 5 });

        await Promise.all([
            delivery.post(guild(), { channelId: "c1" }, as, "one"),
            delivery.post(guild(), { channelId: "c2" }, as, "two"),
            delivery.post(guild(), { channelId: "c1" }, as, "three"),
        ]);

        assert.deepEqual(log, [
            "send:c1:one",
            "move:c2",
            "send:c2:two",
            "move:c1",
            "send:c1:three",
        ]);
    });

    it("keeps one webhook per server", async () => {
        const { delivery, counts } = setup();

        await delivery.post(guild("g1"), { channelId: "c1" }, as, "a");
        await delivery.post(guild("g2"), { channelId: "c9" }, as, "b");

        assert.equal(counts.created, 2);
    });

    it("forgets a webhook that failed, and later posts look it up again", async () => {
        const log: string[] = [];
        let broken = true;
        let lookups = 0;
        const provider: WebhookProvider = {
            find: async () => {
                lookups++;

                return undefined;
            },
            create: async (_g, channelId) => ({
                channelId,
                edit: async () => undefined,
                send: async (options) => {
                    if (broken) throw new Error("Unknown Webhook");
                    log.push(options.content);
                },
            }),
        };
        const delivery = new RelocatingWebhook(provider);

        await assert.rejects(delivery.post(guild(), { channelId: "c1" }, as, "lost"));

        broken = false;
        await delivery.post(guild(), { channelId: "c1" }, as, "kept");

        assert.equal(lookups, 2);
        assert.deepEqual(log, ["kept"]);
    });
});
