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
});
