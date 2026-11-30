import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { execute, name } from "../../../src/events/interactionCreate/settings.js";

/** Touching any of these means the click was routed to a handler. */
const tripwire = () => assert.fail("must not be handled");

describe("interactionCreate settings listener", () => {
    it("registers for interactionCreate", () => {
        assert.equal(name, "interactionCreate");
    });

    it("ignores anything that is not a button or a select menu", async () => {
        const interaction = {
            isButton: () => false,
            isAnySelectMenu: () => false,
            get customId(): string {
                return tripwire() as never;
            },
        };

        await execute(interaction as never);
    });

    it("ignores components that belong to another feature", async () => {
        for (const customId of [
            "degeneral:enter",
            "degeneral:agree",
            "other:thing",
            "xsettings:degeneral:role",
        ]) {
            await execute({
                isButton: () => true,
                isAnySelectMenu: () => false,
                customId,
                update: tripwire,
                deferUpdate: tripwire,
                get guildId(): string {
                    return tripwire() as never;
                },
            } as never);
        }
    });

    it("ignores settings areas it does not know", async () => {
        await execute({
            isButton: () => false,
            isAnySelectMenu: () => true,
            customId: "settings:unknown:thing",
            update: tripwire,
            get guildId(): string {
                return tripwire() as never;
            },
        } as never);
    });
});
