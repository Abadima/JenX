import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MessageFlags } from "discord.js";

import { data, execute } from "../../../../src/commands/admin/settings/chatInput.js";

function fakeInteraction(subcommand: string, inGuild = true) {
    const replies: any[] = [];

    return {
        replies,
        interaction: {
            inGuild: () => inGuild,
            guildId: inGuild ? "g-menu-test" : null,
            guild: null,
            replied: false,
            deferred: false,
            options: { getSubcommand: () => subcommand },
            reply: async (options: unknown) => void replies.push(options),
        } as never,
    };
}

describe("/settings", () => {
    it("has two subcommands and no options: the menus do the rest", () => {
        const json: any = data.toJSON();

        assert.deepEqual(
            json.options.map((option: any) => [option.type, option.name, option.options]),
            [
                [1, "degeneral", []],
                [1, "auto-delete", []],
            ],
        );
    });

    it("stays server-only and Administrator by default", () => {
        const json: any = data.toJSON();

        assert.equal(json.default_member_permissions, "8");
        assert.deepEqual(json.contexts, [0]);
    });

    it("keeps every description within Discord's 100 characters", () => {
        const json: any = data.toJSON();

        for (const option of [json, ...json.options]) {
            assert.ok(option.description.length <= 100, option.name);
        }
    });

    for (const subcommand of ["degeneral", "auto-delete"]) {
        it(`opens the ${subcommand} menu privately`, async () => {
            const { interaction, replies } = fakeInteraction(subcommand);

            await execute(interaction);

            assert.equal(replies.length, 1);
            assert.equal(replies[0].flags, MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral);
            assert.equal(replies[0].components[0].toJSON().type, 17);
            assert.equal(replies[0].content, undefined, "Components V2 messages carry no content");
        });
    }

    it("refuses outside a server", async () => {
        const { interaction, replies } = fakeInteraction("degeneral", false);

        await execute(interaction);

        assert.match(replies[0].content, /only works in a server/);
        assert.equal(replies[0].flags, MessageFlags.Ephemeral);
    });
});
