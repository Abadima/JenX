import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MessageFlags, PermissionFlagsBits } from "discord.js";

import {
    AUTO_DELETE_MENU_ID,
    handleAutoDeleteMenu,
    openAutoDeleteMenu,
    renderAutoDeleteMenu,
    type AutoDeleteMenuGuild,
    type AutoDeleteMenuInteraction,
} from "../../../src/features/auto-delete/menu.js";
import type { MenuMessage } from "../../../src/features/settings/menu.js";

function flatten(message: MenuMessage): any[] {
    const out: any[] = [];
    const walk = (node: any): void => {
        out.push(node);
        for (const child of node.components ?? []) walk(child);
    };

    for (const container of message.components) walk(container.toJSON());

    return out;
}

const select = (message: MenuMessage) =>
    flatten(message).find((node) => node.custom_id === AUTO_DELETE_MENU_ID);
const textOf = (message: MenuMessage) =>
    flatten(message)
        .filter((node) => node.type === 10)
        .map((node) => node.content)
        .join("\n");

/** A bot that is missing the given permissions in the given channels. */
function guildMissing(missingIn: Record<string, string[]> = {}, noMe = false): AutoDeleteMenuGuild {
    return {
        members: {
            me: noMe
                ? null
                : {
                      permissions: { has: () => true },
                      roles: { highest: { comparePositionTo: () => 1 } },
                      permissionsIn: (channel) => ({ missing: () => missingIn[channel] ?? [] }),
                  },
        },
    };
}

function memoryStore(initial: string[] = []) {
    let channels = initial;

    return {
        list: () => channels,
        set: async (_guildId: string, ids: readonly string[]) => void (channels = [...ids]),
    };
}

function click(
    customId: string,
    values: string[] | undefined,
    guild: AutoDeleteMenuGuild | null = guildMissing(),
) {
    const messages: MenuMessage[] = [];
    const interaction: AutoDeleteMenuInteraction = {
        customId,
        guildId: "g1",
        ...(values ? { values } : {}),
        guild,
        update: async (message) => void messages.push(message),
        deferUpdate: async () => undefined,
        editReply: async () => undefined,
    };

    return { interaction, messages };
}

describe("renderAutoDeleteMenu", () => {
    it("is one Components V2 message with one multi-select holding the whole configuration", () => {
        const message = renderAutoDeleteMenu(["c1", "c2"]);

        assert.equal(message.flags, MessageFlags.IsComponentsV2);
        assert.equal(select(message).type, 8);
        assert.equal(select(message).min_values, 0);
        assert.equal(select(message).max_values, 5);
        assert.deepEqual(select(message).channel_types, [0, 5]);
        assert.deepEqual(select(message).default_values, [
            { id: "c1", type: "channel" },
            { id: "c2", type: "channel" },
        ]);
    });

    it("still draws a menu Discord accepts when an older list is longer than five", () => {
        const message = renderAutoDeleteMenu(["c1", "c2", "c3", "c4", "c5", "c6"]);
        const picker = select(message);

        assert.equal(picker.default_values.length, 5);
        assert.ok(picker.default_values.length <= picker.max_values);
        assert.match(textOf(message), /6 channels saved; only the first 5 are shown/);
    });

    it("says nothing about the limit while the list fits", () => {
        assert.doesNotMatch(
            textOf(renderAutoDeleteMenu(["c1", "c2", "c3", "c4", "c5"])),
            /at most/,
        );
    });

    it("shows an empty selection when nothing is cleared", () => {
        assert.equal(select(renderAutoDeleteMenu([])).default_values, undefined);
    });

    it("warns once per channel the bot cannot clean", () => {
        const message = renderAutoDeleteMenu(
            ["c1", "c2", "c3"],
            guildMissing({ c1: ["ManageMessages"], c3: ["ViewChannel", "ManageMessages"] }),
        );
        const text = textOf(message);

        assert.match(text, /<#c1>: missing \*\*Manage Messages\*\*\./);
        assert.match(text, /<#c3>: missing \*\*View Channel\*\*, \*\*Manage Messages\*\*\./);
        assert.doesNotMatch(text, /<#c2>/);
    });

    it("skips the warnings until the bot's own member is known", () => {
        assert.doesNotMatch(
            textOf(renderAutoDeleteMenu(["c1"], guildMissing({ c1: ["ManageMessages"] }, true))),
            /⚠️/,
        );
    });

    it("needs the permissions the deleting really uses", () => {
        const asked: bigint[][] = [];
        const guild: AutoDeleteMenuGuild = {
            members: {
                me: {
                    permissions: { has: () => true },
                    roles: { highest: { comparePositionTo: () => 1 } },
                    permissionsIn: () => ({
                        missing: (permissions) => (asked.push([...permissions]), []),
                    }),
                },
            },
        };

        renderAutoDeleteMenu(["c1"], guild);

        assert.deepEqual(asked, [
            [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageMessages],
        ]);
    });
});

describe("handleAutoDeleteMenu", () => {
    it("makes the picked channels the guild's channels and draws the menu again", async () => {
        const store = memoryStore(["old"]);
        const { interaction, messages } = click(AUTO_DELETE_MENU_ID, ["c1", "c2"]);

        await handleAutoDeleteMenu(interaction, store);

        assert.deepEqual(store.list(), ["c1", "c2"]);
        assert.deepEqual(select(messages[0]!).default_values, [
            { id: "c1", type: "channel" },
            { id: "c2", type: "channel" },
        ]);
    });

    it("never stores more than five channels, whatever it is sent", async () => {
        const store = memoryStore();

        await handleAutoDeleteMenu(
            click(AUTO_DELETE_MENU_ID, ["c1", "c2", "c3", "c4", "c5", "c6", "c7"]).interaction,
            store,
        );

        assert.deepEqual(store.list(), ["c1", "c2", "c3", "c4", "c5"]);
    });

    it("stops deleting everywhere when nothing is picked", async () => {
        const store = memoryStore(["c1"]);

        await handleAutoDeleteMenu(click(AUTO_DELETE_MENU_ID, []).interaction, store);

        assert.deepEqual(store.list(), []);
    });

    it("ignores other controls and clicks outside a server", async () => {
        const store = memoryStore(["c1"]);
        const stray = click("settings:auto-delete:other", ["x"]);
        const noGuild = { ...click(AUTO_DELETE_MENU_ID, ["x"]).interaction, guildId: null };

        await handleAutoDeleteMenu(stray.interaction, store);
        await handleAutoDeleteMenu(noGuild, store);

        assert.deepEqual(store.list(), ["c1"]);
        assert.equal(stray.messages.length, 0);
    });
});

describe("openAutoDeleteMenu", () => {
    it("draws the guild's saved channels", () => {
        const message = openAutoDeleteMenu(guildMissing(), "g1", { list: () => ["c9"] });

        assert.deepEqual(select(message).default_values, [{ id: "c9", type: "channel" }]);
    });
});
