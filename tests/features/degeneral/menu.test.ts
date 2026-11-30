import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MessageFlags, PermissionFlagsBits } from "discord.js";

import {
    DEGENERAL_MENU_IDS as IDS,
    handleDegeneralMenu,
    openDegeneralMenu,
    renderDegeneralMenu,
    type DegeneralMenuGuild,
    type DegeneralMenuInteraction,
} from "../../../src/features/degeneral/menu.js";
import { DegeneralStore, type DegeneralSettings } from "../../../src/features/degeneral/store.js";
import { MAX_PICKED_CHANNELS, type MenuMessage } from "../../../src/features/settings/menu.js";

const ROLE = "role-1";

/** Every component in a message, flattened, the way Discord would receive it. */
function flatten(message: MenuMessage): any[] {
    const out: any[] = [];
    const walk = (node: any): void => {
        out.push(node);
        for (const child of node.components ?? []) walk(child);
    };

    for (const container of message.components) walk(container.toJSON());

    return out;
}

const control = (message: MenuMessage, customId: string) =>
    flatten(message).find((node) => node.custom_id === customId);

const textOf = (message: MenuMessage) =>
    flatten(message)
        .filter((node) => node.type === 10)
        .map((node) => node.content)
        .join("\n");

const settings = (overrides: Partial<DegeneralSettings> = {}): DegeneralSettings => ({
    enabled: true,
    ignored: [],
    ignoredRoles: [],
    ...overrides,
});

describe("renderDegeneralMenu", () => {
    it("is one Components V2 message with a container and the four controls", () => {
        const message = renderDegeneralMenu(settings({ roleId: ROLE }));

        assert.equal(message.flags, MessageFlags.IsComponentsV2);
        assert.equal(message.components.length, 1);
        assert.equal(message.components[0]!.toJSON().type, 17);

        for (const id of Object.values(IDS)) {
            assert.ok(control(message, id), id);
        }
    });

    it("keeps within Discord's limits and gives every control a unique id of the right shape", () => {
        const message = renderDegeneralMenu(
            settings({ roleId: ROLE, ignored: Array.from({ length: 5 }, (_, i) => String(i)) }),
            ["note"],
        );
        const nodes = flatten(message);
        const ids = nodes.filter((node) => node.custom_id).map((node) => node.custom_id as string);

        assert.ok(nodes.length <= 40);
        assert.equal(new Set(ids).size, ids.length);

        for (const id of ids) {
            assert.match(id, /^settings:degeneral:[a-z-]+$/);
            assert.ok(id.length <= 100);
        }

        assert.ok(textOf(message).length <= 4000);
    });

    it("shows the saved role and ignored channels as the selection", () => {
        const message = renderDegeneralMenu(settings({ roleId: ROLE, ignored: ["c1", "c2"] }));

        assert.deepEqual(control(message, IDS.role).default_values, [{ id: ROLE, type: "role" }]);
        assert.deepEqual(control(message, IDS.ignore).default_values, [
            { id: "c1", type: "channel" },
            { id: "c2", type: "channel" },
        ]);
    });

    it("allows at most five ignored channels", () => {
        const message = renderDegeneralMenu(
            settings({ roleId: ROLE, ignored: ["c1", "c2", "c3", "c4", "c5"] }),
        );

        assert.equal(control(message, IDS.ignore).max_values, MAX_PICKED_CHANNELS);
        assert.equal(MAX_PICKED_CHANNELS, 5);
        assert.doesNotMatch(textOf(message), /at most/, "no warning when the list fits");
    });

    it("still draws a menu Discord accepts when an older list is longer than the limit", () => {
        const ignored = ["c1", "c2", "c3", "c4", "c5", "c6", "c7"];
        const message = renderDegeneralMenu(settings({ roleId: ROLE, ignored }));
        const select = control(message, IDS.ignore);

        // Discord rejects a select with more pre-selected values than its maximum.
        assert.deepEqual(
            select.default_values.map((value: any) => value.id),
            ["c1", "c2", "c3", "c4", "c5"],
        );
        assert.ok(select.default_values.length <= select.max_values);
        assert.match(textOf(message), /7 channels saved; only the first 5 are shown/);
    });

    it("lets the role and the ignored channels be emptied, but the panel needs a channel", () => {
        const message = renderDegeneralMenu(settings());

        assert.equal(control(message, IDS.role).min_values, 0);
        assert.equal(control(message, IDS.ignore).min_values, 0);
        assert.equal(control(message, IDS.ignore).max_values, 5);
        assert.equal(control(message, IDS.panel).min_values, 1);
        assert.equal(control(message, IDS.panel).max_values, 1);
        assert.equal(control(message, IDS.role).default_values, undefined);
    });

    it("offers the panel only in channels the bot can write in", () => {
        const types = control(renderDegeneralMenu(settings()), IDS.panel).channel_types;

        assert.deepEqual(types, [0, 5]); // text, announcement
    });

    it("shows the state as an icon in the title: green check while people are let in, gray circle otherwise", () => {
        const off = renderDegeneralMenu(settings());
        const on = renderDegeneralMenu(settings({ roleId: ROLE }));
        const closed = renderDegeneralMenu(settings({ roleId: ROLE, enabled: false }));
        const title = (message: MenuMessage) => textOf(message).split("\n")[0];

        assert.equal(title(on), "## ✅ Degeneral");
        assert.equal(title(off), "## ⚪ Degeneral", "no role yet");
        assert.equal(title(closed), "## ⚪ Degeneral", "role set but access closed");
    });

    it("does not explain itself: no status sentence, just the title and the controls' headings", () => {
        const text = textOf(renderDegeneralMenu(settings({ roleId: ROLE })));

        assert.doesNotMatch(
            text,
            /People who ask|pointed at|Pick a role to turn it on|nobody is asked/i,
        );
        assert.deepEqual(text.split("\n"), [
            "## ✅ Degeneral",
            "**Role**",
            "**Ignored channels** (up to 5).",
            "**Ignored roles** (up to 5).",
            "**Panel**",
        ]);
    });

    it("says what the toggle will do", () => {
        const off = renderDegeneralMenu(settings());
        const on = renderDegeneralMenu(settings({ roleId: ROLE }));
        const closed = renderDegeneralMenu(settings({ roleId: ROLE, enabled: false }));

        assert.equal(control(off, IDS.toggle).disabled, true, "nothing to close without a role");
        assert.equal(control(on, IDS.toggle).label, "Close access");
        assert.equal(control(on, IDS.toggle).disabled, false);
        assert.equal(control(closed, IDS.toggle).label, "Reopen access");
    });

    it("shows the notes it is given", () => {
        assert.match(textOf(renderDegeneralMenu(settings(), ["⚠️ something"])), /something/);
    });
});

/** A guild whose pieces the menu reads, with the bot's abilities adjustable. */
function fakeGuild(
    options: {
        manageRoles?: boolean;
        botAbove?: boolean;
        noMe?: boolean;
        managed?: boolean;
        sendable?: boolean;
        sendFails?: boolean;
    } = {},
) {
    const sent: any[] = [];
    const guild: DegeneralMenuGuild = {
        roles: {
            cache: {
                get: (id) => (id === ROLE ? { id, managed: options.managed ?? false } : undefined),
            },
        },
        members: {
            me: options.noMe
                ? null
                : {
                      permissions: {
                          has: (permission) =>
                              permission === PermissionFlagsBits.ManageRoles &&
                              (options.manageRoles ?? true),
                      },
                      roles: {
                          highest: {
                              comparePositionTo: () => ((options.botAbove ?? true) ? 1 : -1),
                          },
                      },
                      permissionsIn: () => ({ missing: () => [] }),
                  },
        },
        channels: {
            cache: {
                get: (id) =>
                    id === "panel-channel"
                        ? {
                              isSendable: () => options.sendable ?? true,
                              send: async (payload) => {
                                  if (options.sendFails) throw new Error("Missing Access");
                                  sent.push(payload);
                              },
                          }
                        : undefined,
            },
        },
    };

    return { guild, sent };
}

function fakeClick(
    customId: string,
    values: string[] | undefined,
    guild: DegeneralMenuGuild | null,
) {
    const calls: string[] = [];
    const messages: MenuMessage[] = [];
    const interaction: DegeneralMenuInteraction = {
        customId,
        guildId: "g1",
        ...(values ? { values } : {}),
        guild,
        update: async (message) => void (calls.push("update"), messages.push(message)),
        deferUpdate: async () => void calls.push("deferUpdate"),
        editReply: async (message) => void (calls.push("editReply"), messages.push(message)),
    };

    return { interaction, calls, messages };
}

/** A real store on a throwaway file would be slow and noisy; this is the same contract in memory. */
function memoryStore(initial: DegeneralSettings = settings()) {
    let current = initial;

    return {
        get: () => current,
        update: async (_guildId: string, changes: Parameters<DegeneralStore["update"]>[1]) => {
            current = {
                ...(changes.roleId === undefined
                    ? current.roleId
                        ? { roleId: current.roleId }
                        : {}
                    : changes.roleId
                      ? { roleId: changes.roleId }
                      : {}),
                enabled: changes.enabled ?? current.enabled,
                ignored: changes.ignored ?? current.ignored,
                ignoredRoles: changes.ignoredRoles ?? current.ignoredRoles,
            };

            return current;
        },
    };
}

describe("handleDegeneralMenu", () => {
    it("saves the picked role and draws the menu again with it", async () => {
        const store = memoryStore();
        const { guild } = fakeGuild();
        const { interaction, calls, messages } = fakeClick(IDS.role, [ROLE], guild);

        await handleDegeneralMenu(interaction, store);

        assert.equal(store.get().roleId, ROLE);
        assert.deepEqual(calls, ["update"]);
        assert.deepEqual(control(messages[0]!, IDS.role).default_values, [
            { id: ROLE, type: "role" },
        ]);
        assert.match(textOf(messages[0]!), /✅ Degeneral/);
    });

    it("clears the role when nothing is picked", async () => {
        const store = memoryStore(settings({ roleId: ROLE }));
        const { guild } = fakeGuild();

        await handleDegeneralMenu(fakeClick(IDS.role, [], guild).interaction, store);

        assert.equal(store.get().roleId, undefined);
    });

    it("refuses @everyone, which has the guild's id, and says so", async () => {
        const store = memoryStore();
        const { guild } = fakeGuild();
        const { interaction, messages } = fakeClick(IDS.role, ["g1"], guild);

        await handleDegeneralMenu(interaction, store);

        assert.equal(store.get().roleId, undefined);
        assert.match(textOf(messages[0]!), /@everyone/);
    });

    it("refuses a role an integration manages", async () => {
        const store = memoryStore();
        const { guild } = fakeGuild({ managed: true });
        const { interaction, messages } = fakeClick(IDS.role, [ROLE], guild);

        await handleDegeneralMenu(interaction, store);

        assert.equal(store.get().roleId, undefined);
        assert.match(textOf(messages[0]!), /integration manages/);
    });

    it("never stores more than five ignored channels, whatever it is sent", async () => {
        const store = memoryStore();
        const { guild } = fakeGuild();

        await handleDegeneralMenu(
            fakeClick(IDS.ignore, ["c1", "c2", "c3", "c4", "c5", "c6", "c7"], guild).interaction,
            store,
        );

        assert.deepEqual(store.get().ignored, ["c1", "c2", "c3", "c4", "c5"]);
    });

    it("saves ignored channels, and clears them when none are picked", async () => {
        const store = memoryStore();
        const { guild } = fakeGuild();

        await handleDegeneralMenu(fakeClick(IDS.ignore, ["c1", "c2"], guild).interaction, store);
        assert.deepEqual(store.get().ignored, ["c1", "c2"]);

        await handleDegeneralMenu(fakeClick(IDS.ignore, [], guild).interaction, store);
        assert.deepEqual(store.get().ignored, []);
    });

    it("flips the switch each time it is pressed", async () => {
        const store = memoryStore(settings({ roleId: ROLE }));
        const { guild } = fakeGuild();

        await handleDegeneralMenu(fakeClick(IDS.toggle, undefined, guild).interaction, store);
        assert.equal(store.get().enabled, false);

        const { interaction, messages } = fakeClick(IDS.toggle, undefined, guild);

        await handleDegeneralMenu(interaction, store);
        assert.equal(store.get().enabled, true);
        assert.equal(control(messages[0]!, IDS.toggle).label, "Close access");
    });

    it("posts the Enter button in the picked channel, acknowledging first because posting is slow", async () => {
        const store = memoryStore(settings({ roleId: ROLE }));
        const { guild, sent } = fakeGuild();
        const { interaction, calls, messages } = fakeClick(IDS.panel, ["panel-channel"], guild);

        await handleDegeneralMenu(interaction, store);

        assert.deepEqual(calls, ["deferUpdate", "editReply"]);
        assert.equal(sent.length, 1);
        assert.equal(sent[0].components[0].toJSON().components[0].custom_id, "degeneral:enter");
        assert.match(textOf(messages[0]!), /Posted in <#panel-channel>/);
    });

    it("says so when it cannot post, without losing the menu", async () => {
        const store = memoryStore(settings({ roleId: ROLE }));

        for (const options of [{ sendFails: true }, { sendable: false }]) {
            const { guild } = fakeGuild(options);
            const { interaction, messages } = fakeClick(IDS.panel, ["panel-channel"], guild);

            await handleDegeneralMenu(interaction, store);

            assert.match(textOf(messages[0]!), /[Cc]an't post/);
            assert.ok(control(messages[0]!, IDS.role));
        }
    });

    it("warns when the bot cannot give the role out", async () => {
        const noPermission = fakeGuild({ manageRoles: false });
        const tooLow = fakeGuild({ botAbove: false });
        const fine = fakeGuild();
        const unknown = fakeGuild({ noMe: true });
        const textFor = async (guild: DegeneralMenuGuild) => {
            const click = fakeClick(IDS.role, [ROLE], guild);

            await handleDegeneralMenu(click.interaction, memoryStore());

            return textOf(click.messages[0]!);
        };

        assert.match(await textFor(noPermission.guild), /Manage Roles/);
        assert.match(await textFor(tooLow.guild), /\*\*above\*\*/);
        assert.doesNotMatch(await textFor(fine.guild), /⚠️/);
        assert.doesNotMatch(await textFor(unknown.guild), /⚠️/);
    });

    it("ignores controls that belong to something else, and clicks outside a server", async () => {
        const store = memoryStore();
        const { guild } = fakeGuild();
        const stray = fakeClick("settings:degeneral:unknown", ["x"], guild);
        const noGuild = fakeClick(IDS.toggle, undefined, null);

        await handleDegeneralMenu(stray.interaction, store);
        await handleDegeneralMenu(noGuild.interaction, store);

        assert.deepEqual(stray.calls, []);
        assert.deepEqual(noGuild.calls, []);
    });
});

describe("openDegeneralMenu", () => {
    it("draws the saved settings, with a warning when the bot cannot give the role out", () => {
        const { guild } = fakeGuild({ manageRoles: false });
        const message = openDegeneralMenu(guild, "g1", {
            get: () => settings({ roleId: ROLE, ignored: ["c1"] }),
        });

        assert.deepEqual(control(message, IDS.role).default_values, [{ id: ROLE, type: "role" }]);
        assert.match(textOf(message), /Manage Roles/);
    });
});

describe("ignored roles in the menu", () => {
    it("is a role select of up to five that can be emptied", () => {
        const select = control(renderDegeneralMenu(settings({ roleId: ROLE })), IDS.ignoreRoles);

        assert.equal(select.type, 6);
        assert.equal(select.min_values, 0);
        assert.equal(select.max_values, 5);
        assert.equal(select.default_values, undefined);
    });

    it("shows the saved roles as the selection", () => {
        const message = renderDegeneralMenu(
            settings({ roleId: ROLE, ignoredRoles: ["bad1", "bad2"] }),
        );

        assert.deepEqual(control(message, IDS.ignoreRoles).default_values, [
            { id: "bad1", type: "role" },
            { id: "bad2", type: "role" },
        ]);
    });

    it("still draws a menu Discord accepts when an older list is longer than five", () => {
        const ignoredRoles = ["r1", "r2", "r3", "r4", "r5", "r6", "r7"];
        const message = renderDegeneralMenu(settings({ roleId: ROLE, ignoredRoles }));
        const select = control(message, IDS.ignoreRoles);

        assert.equal(select.default_values.length, 5);
        assert.match(textOf(message), /7 roles saved; only the first 5 are shown/);
    });

    it("saves the picked roles, and clears them when none are picked", async () => {
        const store = memoryStore(settings({ roleId: ROLE }));
        const { guild } = fakeGuild();

        await handleDegeneralMenu(
            fakeClick(IDS.ignoreRoles, ["bad1", "bad2"], guild).interaction,
            store,
        );
        assert.deepEqual(store.get().ignoredRoles, ["bad1", "bad2"]);
        assert.equal(store.get().roleId, ROLE, "the Degeneral role is untouched");

        await handleDegeneralMenu(fakeClick(IDS.ignoreRoles, [], guild).interaction, store);
        assert.deepEqual(store.get().ignoredRoles, []);
    });

    it("never stores more than five, whatever it is sent", async () => {
        const store = memoryStore();

        await handleDegeneralMenu(
            fakeClick(IDS.ignoreRoles, ["a", "b", "c", "d", "e", "f", "g"], fakeGuild().guild)
                .interaction,
            store,
        );

        assert.deepEqual(store.get().ignoredRoles, ["a", "b", "c", "d", "e"]);
    });

    it("refuses @everyone, which would block everybody, and says so", async () => {
        const store = memoryStore(settings({ roleId: ROLE, ignoredRoles: ["bad1"] }));
        const { interaction, messages } = fakeClick(
            IDS.ignoreRoles,
            ["g1", "bad2"],
            fakeGuild().guild,
        );

        await handleDegeneralMenu(interaction, store);

        assert.deepEqual(store.get().ignoredRoles, ["bad1"], "nothing was saved");
        assert.match(textOf(messages[0]!), /@everyone can't be ignored/);
    });
});
