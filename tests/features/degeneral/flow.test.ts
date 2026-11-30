import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ButtonStyle, MessageFlags } from "discord.js";

import {
    agreeToDegeneral,
    enterDegeneral,
    hasRole,
    type AgreeInteraction,
    type EnterInteraction,
    type RoleHolder,
} from "../../../src/features/degeneral/flow.js";
import { DEGENERAL_CONFIG } from "../../../src/features/degeneral/config.js";
import type { PendingPrompts } from "../../../src/kernel/prompts.js";
import type { DegeneralSettings } from "../../../src/features/degeneral/store.js";

const ROLE = "role-1";
const settings = (overrides: Partial<DegeneralSettings> = {}): DegeneralSettings => ({
    enabled: true,
    ignored: [],
    ignoredRoles: [],
    ...overrides,
});
const store = { get: (guildId: string) => settings(guildId === "g1" ? { roleId: ROLE } : {}) };
const closedStore = { get: () => settings({ roleId: ROLE, enabled: false }) };

const memberWith = (...roles: string[]): RoleHolder => ({
    roles: { cache: new Set(roles) },
});

function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => {
        resolve = done;
    });

    return { promise, resolve };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

/** Reads back a discord.js builder the way Discord would receive it. */
const json = (value: unknown) => (value as { toJSON(): any }).toJSON();

function enterFake(overrides: Partial<EnterInteraction> = {}) {
    const replies: any[] = [];
    const edits: any[] = [];
    const interaction: EnterInteraction = {
        customId: "degeneral:enter",
        user: { id: "u1" },
        message: { id: "m1" },
        guildId: "g1",
        member: memberWith(),
        reply: async (options) => void replies.push(options),
        editReply: async (options) => void edits.push(options),
        ...overrides,
    };

    return { interaction, replies, edits };
}

function agreeFake(overrides: Partial<AgreeInteraction> = {}) {
    const edits: any[] = [];
    const granted: any[] = [];
    const calls: string[] = [];
    const deleted: string[] = [];
    const interaction: AgreeInteraction = {
        customId: "degeneral:agree",
        channel: {
            messages: {
                delete: async (id) => void (calls.push("delete"), deleted.push(id)),
            },
        },
        guildId: "g1",
        member: memberWith(),
        user: { id: "u1" },
        guild: {
            members: {
                addRole: async (options) => void (calls.push("addRole"), granted.push(options)),
            },
        },
        deferUpdate: async () => void calls.push("deferUpdate"),
        editReply: async (options) => void (calls.push("editReply"), edits.push(options)),
        ...overrides,
    };

    return { interaction, edits, granted, calls, deleted };
}

describe("hasRole", () => {
    it("reads a cached member and a raw API member", () => {
        assert.equal(hasRole(memberWith("a"), "a"), true);
        assert.equal(hasRole(memberWith("a"), "b"), false);
        assert.equal(hasRole({ roles: ["a"] }, "a"), true);
        assert.equal(hasRole({ roles: ["a"] }, "b"), false);
        assert.equal(hasRole(null, "a"), false);
    });
});

describe("enterDegeneral", () => {
    it("shows the notice only to the clicker, with no agree button yet", async () => {
        const gate = deferred();
        const { interaction, replies, edits } = enterFake();

        const running = enterDegeneral(interaction, store, () => gate.promise);

        await tick();

        assert.equal(replies.length, 1);
        assert.equal(replies[0].flags, MessageFlags.Ephemeral);
        assert.equal(replies[0].components, undefined);
        assert.equal(json(replies[0].embeds[0]).description, DEGENERAL_CONFIG.notice);
        assert.equal(edits.length, 0, "the button must not exist before the delay is over");

        gate.resolve();
        await running;
    });

    it("adds the green agree button once the delay has passed", async () => {
        const gate = deferred();
        const { interaction, edits } = enterFake();

        const running = enterDegeneral(interaction, store, () => gate.promise);

        await tick();
        assert.equal(edits.length, 0);

        gate.resolve();
        await running;

        assert.equal(edits.length, 1);
        assert.equal(json(edits[0].embeds[0]).description, DEGENERAL_CONFIG.notice);

        const [button] = json(edits[0].components[0]).components;

        assert.equal(button.style, ButtonStyle.Success);
        assert.equal(button.custom_id, "degeneral:agree");
        assert.equal(button.label, DEGENERAL_CONFIG.buttons.agree);
    });

    it("waits the configured delay by default", async () => {
        const { interaction, edits } = enterFake();
        const requested: unknown[] = [];
        const realSetTimeout = globalThis.setTimeout;

        // Record the delay but fire at once, so the test does not really wait 5s.
        globalThis.setTimeout = ((callback: () => void, ms?: number) => {
            requested.push(ms);

            return realSetTimeout(callback, 0);
        }) as typeof setTimeout;

        try {
            await enterDegeneral(interaction, store);
        } finally {
            globalThis.setTimeout = realSetTimeout;
        }

        assert.deepEqual(requested, [DEGENERAL_CONFIG.readDelayMs]);
        assert.equal(edits.length, 1);
    });

    it("never grants anything: the interaction has no way to", async () => {
        const { interaction } = enterFake();

        assert.equal("guild" in interaction, false);
        await enterDegeneral(interaction, store, async () => undefined);
    });

    it("says so when the server has no role set up", async () => {
        const { interaction, replies, edits } = enterFake({ guildId: "g2" });

        await enterDegeneral(interaction, store, async () => undefined);

        assert.match(replies[0].content, /isn't set up/);
        assert.equal(replies[0].flags, MessageFlags.Ephemeral);
        assert.equal(edits.length, 0);
    });

    it("says access is closed, and shows no notice, while the setting is off", async () => {
        const { interaction, replies, edits } = enterFake();

        await enterDegeneral(interaction, closedStore, async () => undefined);

        assert.match(replies[0].content, /closed/);
        assert.equal(replies[0].embeds, undefined);
        assert.equal(edits.length, 0);
    });

    it("works only in a server", async () => {
        const { interaction, replies } = enterFake({ guildId: null });

        await enterDegeneral(interaction, store, async () => undefined);

        assert.match(replies[0].content, /isn't set up/);
    });

    it("skips the notice for someone who already has the role", async () => {
        const { interaction, replies, edits } = enterFake({ member: memberWith(ROLE) });

        await enterDegeneral(interaction, store, async () => undefined);

        assert.match(replies[0].content, /already have access/);
        assert.equal(replies[0].embeds, undefined);
        assert.equal(edits.length, 0);
    });
});

describe("agreeToDegeneral", () => {
    it("acknowledges first, then grants the configured role", async () => {
        const { interaction, granted, edits, calls } = agreeFake();

        await agreeToDegeneral(interaction, store);

        assert.deepEqual(calls, ["deferUpdate", "addRole", "editReply"]);
        assert.deepEqual(granted, [
            { user: "u1", role: ROLE, reason: "Agreed to the Degeneral notice" },
        ]);
        assert.match(edits[0].content, new RegExp(`<@&${ROLE}>`));
    });

    it("removes the notice and the button once done", async () => {
        const { interaction, edits } = agreeFake();

        await agreeToDegeneral(interaction, store);

        assert.deepEqual(edits[0].embeds, []);
        assert.deepEqual(edits[0].components, []);
    });

    it("grants nothing when the role is no longer configured", async () => {
        const { interaction, granted, edits } = agreeFake({ guildId: "g2" });

        await agreeToDegeneral(interaction, store);

        assert.equal(granted.length, 0);
        assert.match(edits[0].content, /isn't set up/);
    });

    it("grants nothing while access is closed, even from a notice that was already open", async () => {
        const { interaction, granted, edits } = agreeFake();

        await agreeToDegeneral(interaction, closedStore);

        assert.equal(granted.length, 0);
        assert.match(edits[0].content, /closed/);
    });

    it("grants nothing twice", async () => {
        const { interaction, granted, edits } = agreeFake({ member: memberWith(ROLE) });

        await agreeToDegeneral(interaction, store);

        assert.equal(granted.length, 0);
        assert.match(edits[0].content, /already have access/);
    });

    it("tells the person when Discord refuses, without throwing", async () => {
        const { interaction, edits } = agreeFake({
            guild: {
                members: {
                    addRole: async () => {
                        throw new Error("Missing Permissions");
                    },
                },
            },
        });

        await agreeToDegeneral(interaction, store);

        assert.match(edits[0].content, /couldn't give you the role/);
        assert.deepEqual(edits[0].components, []);
    });
});

/** Stands in for the janitor: records which prompts were released. */
function janitorFake() {
    const released: string[] = [];

    return {
        released,
        janitor: { release: (id: string) => void released.push(id) } as Pick<
            PendingPrompts,
            "release"
        >,
    };
}

describe("the prompt the asker answers", () => {
    const PROMPT = "prompt-9";

    describe("enterDegeneral", () => {
        const agreeIdFor = async (customId: string, clicker: string) => {
            const { interaction, edits } = enterFake({
                customId,
                user: { id: clicker },
                message: { id: PROMPT },
            });

            await enterDegeneral(interaction, store, async () => undefined);

            return json(edits[0].components[0]).components[0].custom_id;
        };

        it("passes the prompt on to the agree button when the person it was for clicks", async () => {
            assert.equal(await agreeIdFor("degeneral:enter:u1", "u1"), `degeneral:agree:${PROMPT}`);
        });

        it("does not when someone else clicks it, so the asker's prompt stays for them", async () => {
            assert.equal(await agreeIdFor("degeneral:enter:u1", "u2"), "degeneral:agree");
        });

        it("does not for a panel, which must never be deleted", async () => {
            assert.equal(await agreeIdFor("degeneral:enter", "u1"), "degeneral:agree");
        });
    });

    describe("agreeToDegeneral", () => {
        it("deletes the prompt once the role is granted, after confirming to the person", async () => {
            const { interaction, calls, deleted } = agreeFake({
                customId: `degeneral:agree:${PROMPT}`,
            });
            const { janitor, released } = janitorFake();

            await agreeToDegeneral(interaction, store, janitor);

            assert.deepEqual(deleted, [PROMPT]);
            assert.deepEqual(
                released,
                [PROMPT],
                "its timer is cancelled so it is not deleted twice",
            );
            assert.deepEqual(calls, ["deferUpdate", "addRole", "editReply", "delete"]);
        });

        it("leaves the channel alone when the button carries no prompt", async () => {
            const { interaction, deleted } = agreeFake();
            const { janitor, released } = janitorFake();

            await agreeToDegeneral(interaction, store, janitor);

            assert.deepEqual([deleted, released], [[], []]);
        });

        it("deletes the prompt when they turn out to have the role already, since they are done", async () => {
            const { interaction, granted, deleted } = agreeFake({
                customId: `degeneral:agree:${PROMPT}`,
                member: memberWith(ROLE),
            });

            await agreeToDegeneral(interaction, store, janitorFake().janitor);

            assert.equal(granted.length, 0);
            assert.deepEqual(deleted, [PROMPT]);
        });

        it("keeps the prompt when the role could not be given, so they can try again", async () => {
            const { interaction, deleted } = agreeFake({
                customId: `degeneral:agree:${PROMPT}`,
                guild: {
                    members: {
                        addRole: async () => {
                            throw new Error("Missing Permissions");
                        },
                    },
                },
            });
            const { janitor, released } = janitorFake();

            await agreeToDegeneral(interaction, store, janitor);

            assert.deepEqual([deleted, released], [[], []]);
        });

        it("keeps the prompt while access is closed or not set up", async () => {
            for (const closed of [closedStore, { get: () => settings() }]) {
                const { interaction, deleted } = agreeFake({
                    customId: `degeneral:agree:${PROMPT}`,
                });

                await agreeToDegeneral(interaction, closed, janitorFake().janitor);

                assert.deepEqual(deleted, []);
            }
        });

        it("still confirms when the prompt is already gone or cannot be deleted", async () => {
            for (const error of [
                Object.assign(new Error("Unknown Message"), { code: 10008 }),
                new Error("Missing Permissions"),
            ]) {
                const { interaction, edits } = agreeFake({
                    customId: `degeneral:agree:${PROMPT}`,
                    channel: {
                        messages: {
                            delete: async () => {
                                throw error;
                            },
                        },
                    },
                });

                await agreeToDegeneral(interaction, store, janitorFake().janitor);

                assert.match(edits[0].content, /You now have access/);
            }
        });

        it("does nothing about the prompt when the channel is not known", async () => {
            const { interaction, edits } = agreeFake({
                customId: `degeneral:agree:${PROMPT}`,
                channel: null,
            });
            const { janitor, released } = janitorFake();

            await agreeToDegeneral(interaction, store, janitor);

            assert.match(edits[0].content, /You now have access/);
            assert.deepEqual(released, [], "its timer stays, so it is still cleaned up");
        });
    });
});

describe("ignored roles", () => {
    const blocking = { get: () => settings({ roleId: ROLE, ignoredRoles: ["bad"] }) };
    const CANT = /can't get access/;

    describe("enterDegeneral", () => {
        it("refuses someone with an ignored role, without showing the notice", async () => {
            const { interaction, replies, edits } = enterFake({ member: memberWith("bad") });

            await enterDegeneral(interaction, blocking, async () => undefined);

            assert.match(replies[0].content, CANT);
            assert.equal(replies[0].flags, MessageFlags.Ephemeral);
            assert.equal(replies[0].embeds, undefined);
            assert.equal(edits.length, 0, "no agree button");
        });

        it("reads a member the API gave as plain role ids", async () => {
            const { interaction, replies } = enterFake({ member: { roles: ["x", "bad"] } });

            await enterDegeneral(interaction, blocking, async () => undefined);

            assert.match(replies[0].content, CANT);
        });

        it("lets everyone else through to the notice", async () => {
            const { interaction, replies, edits } = enterFake({ member: memberWith("unrelated") });

            await enterDegeneral(interaction, blocking, async () => undefined);

            assert.equal(json(replies[0].embeds[0]).description, DEGENERAL_CONFIG.notice);
            assert.equal(edits.length, 1);
        });

        it("says they already have access when they have that role too", async () => {
            const { interaction, replies } = enterFake({ member: memberWith(ROLE, "bad") });

            await enterDegeneral(interaction, blocking, async () => undefined);

            assert.match(replies[0].content, /already have access/);
        });
    });

    describe("agreeToDegeneral", () => {
        it("never grants the role, even from a notice opened before they got the ignored role", async () => {
            const { interaction, granted, edits } = agreeFake({ member: memberWith("bad") });

            await agreeToDegeneral(interaction, blocking, janitorFake().janitor);

            assert.equal(granted.length, 0);
            assert.match(edits[0].content, CANT);
            assert.deepEqual(edits[0].components, [], "the agree button cannot be pressed again");
        });

        it("grants it to everyone else", async () => {
            const { interaction, granted } = agreeFake({ member: memberWith("unrelated") });

            await agreeToDegeneral(interaction, blocking, janitorFake().janitor);

            assert.equal(granted.length, 1);
        });
    });
});
