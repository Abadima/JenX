import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    handleDegeneralMention,
    type DegeneralCooldowns,
    type DegeneralMessage,
} from "../../../src/events/messageCreate/degeneral.js";
import { DEGENERAL_CONFIG } from "../../../src/features/degeneral/config.js";
import type { DegeneralSettings } from "../../../src/features/degeneral/store.js";
import type { PendingPrompts } from "../../../src/kernel/prompts.js";
import { ChannelCooldown } from "../../../src/features/message-assistant/cooldown.js";

const ROLE = "role-1";
const settings = (overrides: Partial<DegeneralSettings> = {}): DegeneralSettings => ({
    enabled: true,
    ignored: [],
    ignoredRoles: [],
    ...overrides,
});
const storeWith = (overrides: Partial<DegeneralSettings> = {}) => ({
    get: (guildId: string) => settings(guildId === "g1" ? { roleId: ROLE, ...overrides } : {}),
});
const store = storeWith();

const cooldowns = (): DegeneralCooldowns => ({
    channels: new ChannelCooldown(DEGENERAL_CONFIG.channelCooldownMs),
    users: new ChannelCooldown(DEGENERAL_CONFIG.userCooldownMs),
    members: new ChannelCooldown(DEGENERAL_CONFIG.memberMemoryMs),
});

/** Runs `body` with `Date.now` under the test's control. */
async function withClock(body: (at: (ms: number) => void) => Promise<void>): Promise<void> {
    const realNow = Date.now;

    try {
        await body((ms) => {
            Date.now = () => 1_700_000_000_000 + ms;
        });
    } finally {
        Date.now = realNow;
    }
}

function fakeMessage(overrides: Partial<DegeneralMessage> & { roles?: string[] } = {}) {
    const { roles = [], ...rest } = overrides;
    const replies: any[] = [];
    const fetched: string[] = [];
    const message: DegeneralMessage = {
        content: "where did degeneral go",
        guildId: "g1",
        channelId: "c1",
        channel: { isThread: () => false },
        author: { id: "u1" },
        guild: {
            members: {
                fetch: async (userId) => {
                    fetched.push(userId);

                    return { roles: { cache: new Set(roles) } };
                },
            },
        },
        reply: async (options) => {
            replies.push(options);

            return { id: `prompt-${replies.length}`, delete: async () => undefined };
        },
        ...rest,
    };

    return { message, replies, fetched };
}

describe("handleDegeneralMention", () => {
    it("points someone without the role at the Enter button", async () => {
        const { message, replies } = fakeMessage();

        assert.equal(await handleDegeneralMention(message, store, cooldowns()), true);

        assert.equal(replies.length, 1);
        assert.equal(replies[0].content, DEGENERAL_CONFIG.prompt);
        assert.deepEqual(replies[0].allowedMentions, { repliedUser: false });

        const [button] = replies[0].components[0].toJSON().components;

        assert.equal(button.custom_id, "degeneral:enter:u1");
    });

    it("ignores a casual mention that is not an ask", async () => {
        for (const content of [
            "degeneral is so unhinged lol",
            "i love degeneral",
            "who is in degeneral rn",
        ]) {
            const { message, replies, fetched } = fakeMessage({ content });

            assert.equal(await handleDegeneralMention(message, store, cooldowns()), false, content);
            assert.equal(replies.length + fetched.length, 0, content);
        }
    });

    it("prompts on the ways people actually ask", async () => {
        for (const content of [
            "how do i get into degeneral",
            "can someone add me to degeneral",
            "degeneral is gone",
        ]) {
            const { message, replies } = fakeMessage({ content });

            assert.equal(await handleDegeneralMention(message, store, cooldowns()), true, content);
            assert.equal(replies.length, 1, content);
        }
    });

    it("does nothing when the message does not mention it", async () => {
        const { message, replies, fetched } = fakeMessage({ content: "general chat is quiet" });

        assert.equal(await handleDegeneralMention(message, store, cooldowns()), false);
        assert.equal(replies.length + fetched.length, 0);
    });

    it("does nothing in a server with no role set up, and does not even look the member up", async () => {
        const { message, replies, fetched } = fakeMessage({ guildId: "g2" });

        assert.equal(await handleDegeneralMention(message, store, cooldowns()), false);
        assert.equal(replies.length + fetched.length, 0);
    });

    it("ignores DMs", async () => {
        const { message, replies } = fakeMessage({ guildId: null, guild: null });

        assert.equal(await handleDegeneralMention(message, store, cooldowns()), false);
        assert.equal(replies.length, 0);
    });

    it("leaves members who already have the role alone", async () => {
        const { message, replies } = fakeMessage({ roles: [ROLE] });

        assert.equal(await handleDegeneralMention(message, store, cooldowns()), false);
        assert.equal(replies.length, 0);
    });

    it("does not spend the channel's cooldown on a member who already has the role", async () => {
        const shared = cooldowns();
        const member = fakeMessage({ roles: [ROLE] });
        const newcomer = fakeMessage({ author: { id: "u2" } });

        await handleDegeneralMention(member.message, store, shared);

        assert.equal(await handleDegeneralMention(newcomer.message, store, shared), true);
    });

    it("remembers a member who has the role, so they are looked up once, not on every ask", async () => {
        const shared = cooldowns();
        const member = fakeMessage({ roles: [ROLE] });

        for (let ask = 0; ask < 5; ask++) {
            assert.equal(await handleDegeneralMention(member.message, store, shared), false);
        }

        assert.deepEqual(member.fetched, ["u1"]);
        assert.equal(member.replies.length, 0);
    });

    it("sends one prompt per channel at a time", async () => {
        const shared = cooldowns();
        const first = fakeMessage();
        const second = fakeMessage({ author: { id: "u2" } });
        const elsewhere = fakeMessage({ author: { id: "u3" }, channelId: "c2" });

        assert.equal(await handleDegeneralMention(first.message, store, shared), true);
        assert.equal(await handleDegeneralMention(second.message, store, shared), false);
        assert.equal(await handleDegeneralMention(elsewhere.message, store, shared), true);
        assert.equal(second.replies.length, 0);
    });

    it("prompts the same person only once, wherever they say it", async () => {
        const shared = cooldowns();
        const first = fakeMessage();
        const again = fakeMessage({ channelId: "c2" });

        assert.equal(await handleDegeneralMention(first.message, store, shared), true);
        assert.equal(await handleDegeneralMention(again.message, store, shared), false);
    });

    it("prompts the same person again after 15 seconds, not sooner", async () => {
        await withClock(async (at) => {
            const shared = cooldowns();
            const ask = (channelId: string) => fakeMessage({ channelId }).message;

            at(0);
            assert.equal(await handleDegeneralMention(ask("c1"), store, shared), true);

            at(14_999);
            assert.equal(await handleDegeneralMention(ask("c2"), store, shared), false, "14.999s");

            at(15_000);
            assert.equal(await handleDegeneralMention(ask("c2"), store, shared), true, "15s");
        });
    });

    it("keeps remembering a member who has the role long after the prompt cooldown", async () => {
        await withClock(async (at) => {
            const shared = cooldowns();
            const member = fakeMessage({ roles: [ROLE] });

            at(0);
            await handleDegeneralMention(member.message, store, shared);

            at(10 * 60_000);
            await handleDegeneralMention(member.message, store, shared);

            assert.deepEqual(member.fetched, ["u1"]);
        });
    });

    it("a person-cooldown refusal frees the channel again", async () => {
        const shared = cooldowns();

        await handleDegeneralMention(fakeMessage().message, store, shared);

        // u1 is on cooldown; the refusal must not leave channel c2 reserved.
        await handleDegeneralMention(fakeMessage({ channelId: "c2" }).message, store, shared);

        const other = fakeMessage({ channelId: "c2", author: { id: "u2" } });

        assert.equal(await handleDegeneralMention(other.message, store, shared), true);
    });

    it("releases the cooldown when the reply fails, so the next mention can try again", async () => {
        const shared = cooldowns();
        const failing = fakeMessage({
            reply: async () => {
                throw new Error("Missing Permissions");
            },
        });

        await assert.rejects(
            handleDegeneralMention(failing.message, store, shared),
            /Missing Permissions/,
        );

        assert.equal(await handleDegeneralMention(fakeMessage().message, store, shared), true);
    });

    it("releases the cooldown when looking the member up fails", async () => {
        const shared = cooldowns();
        const failing = fakeMessage({
            guild: {
                members: {
                    fetch: async () => {
                        throw new Error("Unknown Member");
                    },
                },
            },
        });

        await assert.rejects(
            handleDegeneralMention(failing.message, store, shared),
            /Unknown Member/,
        );

        assert.equal(await handleDegeneralMention(fakeMessage().message, store, shared), true);
    });

    it("does nothing at all while Degeneral is switched off", async () => {
        const { message, replies, fetched } = fakeMessage();

        assert.equal(
            await handleDegeneralMention(message, storeWith({ enabled: false }), cooldowns()),
            false,
        );
        assert.equal(replies.length + fetched.length, 0);
    });

    it("does nothing in an ignored channel, without looking anyone up", async () => {
        const { message, replies, fetched } = fakeMessage();

        assert.equal(
            await handleDegeneralMention(message, storeWith({ ignored: ["c1"] }), cooldowns()),
            false,
        );
        assert.equal(replies.length + fetched.length, 0);
    });

    it("still prompts in channels that are not ignored", async () => {
        const { message, replies } = fakeMessage();

        assert.equal(
            await handleDegeneralMention(message, storeWith({ ignored: ["other"] }), cooldowns()),
            true,
        );
        assert.equal(replies.length, 1);
    });

    it("ignoring a channel covers its threads", async () => {
        const inThread = fakeMessage({
            channelId: "thread-1",
            channel: { isThread: () => true, parentId: "c1" },
        });
        const elsewhere = fakeMessage({
            channelId: "thread-2",
            channel: { isThread: () => true, parentId: "c9" },
            author: { id: "u2" },
        });
        const shared = cooldowns();
        const ignoring = storeWith({ ignored: ["c1"] });

        assert.equal(await handleDegeneralMention(inThread.message, ignoring, shared), false);
        assert.equal(inThread.fetched.length, 0);
        assert.equal(await handleDegeneralMention(elsewhere.message, ignoring, shared), true);
    });

    it("does not mistake a category for a thread's parent", async () => {
        // A normal channel's parentId is its category; only threads count.
        const { message } = fakeMessage({
            channel: { isThread: () => false, parentId: "c1" },
            channelId: "c5",
        });

        assert.equal(
            await handleDegeneralMention(message, storeWith({ ignored: ["c1"] }), cooldowns()),
            true,
        );
    });

    describe("the prompt it posts", () => {
        const janitorFake = () => {
            const kept: { id: string; lifetimeMs: number }[] = [];

            return {
                kept,
                janitor: {
                    keep: (message: { id: string }, lifetimeMs: number) =>
                        void kept.push({ id: message.id, lifetimeMs }),
                } as Pick<PendingPrompts, "keep">,
            };
        };

        it("puts the asker's id on the button, so only their agreeing clears it", async () => {
            const { message, replies } = fakeMessage({ author: { id: "u7" } });

            await handleDegeneralMention(message, store, cooldowns(), janitorFake().janitor);

            assert.equal(
                replies[0].components[0].toJSON().components[0].custom_id,
                "degeneral:enter:u7",
            );
        });

        it("still posts if the message is deleted first, which another handler may do", async () => {
            const { message, replies } = fakeMessage();

            await handleDegeneralMention(message, store, cooldowns(), janitorFake().janitor);

            assert.equal(replies[0].failIfNotExists, false);
        });

        it("registers it as a pending prompt that deletes itself after a minute", async () => {
            const { message } = fakeMessage();
            const { kept, janitor } = janitorFake();

            await handleDegeneralMention(message, store, cooldowns(), janitor);

            assert.deepEqual(kept, [{ id: "prompt-1", lifetimeMs: 60_000 }]);
        });

        it("tracks nothing when nobody was prompted", async () => {
            const { kept, janitor } = janitorFake();
            const shared = cooldowns();

            await handleDegeneralMention(
                fakeMessage({ roles: [ROLE] }).message,
                store,
                shared,
                janitor,
            );
            await handleDegeneralMention(
                fakeMessage({ content: "i love degen" }).message,
                store,
                shared,
                janitor,
            );
            await handleDegeneralMention(
                fakeMessage().message,
                storeWith({ ignored: ["c1"] }),
                shared,
                janitor,
            );
            await handleDegeneralMention(
                fakeMessage().message,
                storeWith({ enabled: false }),
                shared,
                janitor,
            );

            assert.deepEqual(kept, []);
        });

        it("tracks nothing when the prompt could not be sent", async () => {
            const { kept, janitor } = janitorFake();
            const failing = fakeMessage({
                reply: async () => {
                    throw new Error("Missing Permissions");
                },
            });

            await assert.rejects(
                handleDegeneralMention(failing.message, store, cooldowns(), janitor),
            );

            assert.deepEqual(kept, []);
        });
    });

    it("prompts in a channel every 30 seconds, not sooner", async () => {
        const realNow = Date.now;
        const start = 1_700_000_000_000;
        const shared = cooldowns();
        const asks = (id: string) => fakeMessage({ author: { id } }).message;

        try {
            Date.now = () => start;
            assert.equal(await handleDegeneralMention(asks("u1"), store, shared), true);

            Date.now = () => start + 29_999;
            assert.equal(
                await handleDegeneralMention(asks("u2"), store, shared),
                false,
                "29.999s later",
            );

            Date.now = () => start + 30_000;
            assert.equal(
                await handleDegeneralMention(asks("u3"), store, shared),
                true,
                "30s later",
            );
        } finally {
            Date.now = realNow;
        }
    });

    describe("ignored roles", () => {
        const blocking = storeWith({ ignoredRoles: ["bad"] });

        it("does not prompt someone with an ignored role", async () => {
            const { message, replies } = fakeMessage({ roles: ["bad"] });

            assert.equal(await handleDegeneralMention(message, blocking, cooldowns()), false);
            assert.equal(replies.length, 0);
        });

        it("remembers them like a role-holder, so they are looked up once", async () => {
            const shared = cooldowns();
            const member = fakeMessage({ roles: ["bad"] });

            for (let ask = 0; ask < 4; ask++) {
                await handleDegeneralMention(member.message, blocking, shared);
            }

            assert.deepEqual(member.fetched, ["u1"]);
        });

        it("does not spend the channel's cooldown on them", async () => {
            const shared = cooldowns();
            const newcomer = fakeMessage({ author: { id: "u2" } });

            await handleDegeneralMention(fakeMessage({ roles: ["bad"] }).message, blocking, shared);

            assert.equal(await handleDegeneralMention(newcomer.message, blocking, shared), true);
        });

        it("still prompts someone whose roles are not ignored", async () => {
            const { message, replies } = fakeMessage({ roles: ["unrelated"] });

            assert.equal(await handleDegeneralMention(message, blocking, cooldowns()), true);
            assert.equal(replies.length, 1);
        });
    });
});
