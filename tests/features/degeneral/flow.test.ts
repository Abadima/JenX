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
import type { DegeneralSettings } from "../../../src/features/degeneral/store.js";

const ROLE = "role-1";
const settings = (overrides: Partial<DegeneralSettings> = {}): DegeneralSettings => ({
    enabled: true,
    ignored: [],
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
    const interaction: AgreeInteraction = {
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

    return { interaction, edits, granted, calls };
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
