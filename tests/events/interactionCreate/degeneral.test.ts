import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { execute, name } from "../../../src/events/interactionCreate/degeneral.js";

describe("interactionCreate degeneral listener", () => {
    it("registers for interactionCreate", () => {
        assert.equal(name, "interactionCreate");
    });

    it("ignores anything that is not a button", async () => {
        let touched = false;
        const interaction = {
            isButton: () => false,
            get customId(): string {
                touched = true;

                return "degeneral:enter";
            },
        };

        await execute(interaction as never);

        assert.equal(touched, false);
    });

    it("ignores buttons that belong to something else", async () => {
        const interaction = {
            isButton: () => true,
            customId: "something-else:go",
            reply: () => assert.fail("must not answer another feature's button"),
            deferUpdate: () => assert.fail("must not answer another feature's button"),
        };

        await execute(interaction as never);
    });

    it("answers the Enter button, with or without the asker's id on it", async () => {
        for (const customId of ["degeneral:enter", "degeneral:enter:42"]) {
            const replies: any[] = [];

            await execute({
                isButton: () => true,
                customId,
                // A server nobody configured, so the reply is the harmless "not set up".
                guildId: "g-listener-test",
                user: { id: "u1" },
                member: null,
                message: { id: "m1" },
                reply: async (options: unknown) => void replies.push(options),
                editReply: async () => undefined,
            } as never);

            assert.equal(replies.length, 1, customId);
            assert.match(replies[0].content, /isn't set up/, customId);
        }
    });

    it("answers the agree button, with or without a prompt id on it", async () => {
        for (const customId of ["degeneral:agree", "degeneral:agree:42"]) {
            const edits: any[] = [];

            await execute({
                isButton: () => true,
                customId,
                guildId: "g-listener-test",
                guild: null,
                user: { id: "u1" },
                member: null,
                channel: null,
                deferUpdate: async () => undefined,
                editReply: async (options: unknown) => void edits.push(options),
            } as never);

            assert.equal(edits.length, 1, customId);
            assert.match(edits[0].content, /isn't set up/, customId);
        }
    });

    it("ignores degeneral ids it does not know", async () => {
        await execute({
            isButton: () => true,
            customId: "degeneral:other:1",
            reply: () => assert.fail("unknown action"),
            deferUpdate: () => assert.fail("unknown action"),
        } as never);
    });
});
