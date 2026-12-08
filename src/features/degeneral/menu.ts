import { degeneralStore, type DegeneralSettings, type DegeneralStore } from "./store.js";
import { DEGENERAL_CONFIG } from "./config.js";
import { enterRow } from "./flow.js";

import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ChannelSelectMenuBuilder,
    ChannelType,
    ContainerBuilder,
    PermissionFlagsBits,
    RoleSelectMenuBuilder,
    SeparatorBuilder,
} from "discord.js";
import { Logena } from "logena";

import {
    MAX_PICKED_CHANNELS,
    MAX_PICKED_ROLES,
    menuId,
    menuMessage,
    overLimitNote,
    text,
    type BotMember,
    type MenuInteraction,
    type MenuMessage,
} from "../settings/menu.js";

export const DEGENERAL_MENU_IDS = {
    role: menuId("degeneral", "role"),
    ignore: menuId("degeneral", "ignore"),
    ignoreRoles: menuId("degeneral", "ignore-roles"),
    toggle: menuId("degeneral", "toggle"),
    panel: menuId("degeneral", "panel"),
} as const;

/** Where Degeneral requests can be ignored: anywhere people type, forums included (their posts are threads). */
const IGNORABLE = [
    ChannelType.GuildText,
    ChannelType.GuildAnnouncement,
    ChannelType.GuildVoice,
    ChannelType.GuildStageVoice,
    ChannelType.GuildForum,
] as const;

const PANEL_CHANNELS = [ChannelType.GuildText, ChannelType.GuildAnnouncement] as const;

const row = <T extends RoleSelectMenuBuilder | ChannelSelectMenuBuilder | ButtonBuilder>(
    component: T,
) => new ActionRowBuilder<T>().addComponents(component);

/** ✅ while people are being let in, ⚪ when there is no role or access is closed. */
const stateIcon = (settings: DegeneralSettings): string =>
    settings.roleId && settings.enabled ? "✅" : "⚪";

/** Draws the menu from the settings; `notes` are one-off lines such as warnings or "posted". */
export function renderDegeneralMenu(
    settings: DegeneralSettings,
    notes: readonly string[] = [],
): MenuMessage {
    const roleSelect = new RoleSelectMenuBuilder()
        .setCustomId(DEGENERAL_MENU_IDS.role)
        .setPlaceholder("Pick the Degeneral role")
        .setMinValues(0)
        .setMaxValues(1);

    if (settings.roleId) roleSelect.setDefaultRoles(settings.roleId);

    const ignoreSelect = new ChannelSelectMenuBuilder()
        .setCustomId(DEGENERAL_MENU_IDS.ignore)
        .setPlaceholder("No channels ignored")
        .setChannelTypes(...IGNORABLE)
        .setMinValues(0)
        .setMaxValues(MAX_PICKED_CHANNELS);

    if (settings.ignored.length) {
        ignoreSelect.setDefaultChannels(settings.ignored.slice(0, MAX_PICKED_CHANNELS));
    }

    const ignoreRolesSelect = new RoleSelectMenuBuilder()
        .setCustomId(DEGENERAL_MENU_IDS.ignoreRoles)
        .setPlaceholder("No roles ignored")
        .setMinValues(0)
        .setMaxValues(MAX_PICKED_ROLES);

    if (settings.ignoredRoles.length) {
        ignoreRolesSelect.setDefaultRoles(settings.ignoredRoles.slice(0, MAX_PICKED_ROLES));
    }

    const toggle = new ButtonBuilder()
        .setCustomId(DEGENERAL_MENU_IDS.toggle)
        .setLabel(settings.enabled ? "Close access" : "Reopen access")
        .setStyle(settings.enabled ? ButtonStyle.Secondary : ButtonStyle.Success)
        .setDisabled(!settings.roleId);

    const panelSelect = new ChannelSelectMenuBuilder()
        .setCustomId(DEGENERAL_MENU_IDS.panel)
        .setPlaceholder("Post the Enter button in…")
        .setChannelTypes(...PANEL_CHANNELS)
        .setMinValues(1)
        .setMaxValues(1);

    return menuMessage(
        new ContainerBuilder()
            .setAccentColor(DEGENERAL_CONFIG.color)
            .addTextDisplayComponents(
                text(
                    [
                        `## ${stateIcon(settings)} Degeneral`,
                        ...notes,
                        ...overLimitNote(settings.ignored.length),
                        ...overLimitNote(settings.ignoredRoles.length, "roles"),
                    ].join("\n"),
                ),
            )
            .addSeparatorComponents(new SeparatorBuilder())
            .addTextDisplayComponents(text("**Role**"))
            .addActionRowComponents(row(roleSelect))
            .addTextDisplayComponents(text(`**Ignored channels** (up to ${MAX_PICKED_CHANNELS}).`))
            .addActionRowComponents(row(ignoreSelect))
            .addTextDisplayComponents(text(`**Ignored roles** (up to ${MAX_PICKED_ROLES}).`))
            .addActionRowComponents(row(ignoreRolesSelect))
            .addSeparatorComponents(new SeparatorBuilder())
            .addActionRowComponents(row(toggle))
            .addTextDisplayComponents(text("**Panel**"))
            .addActionRowComponents(row(panelSelect)),
    );
}

/** What the menu needs from the guild; a real `Guild` satisfies it. */
export interface DegeneralMenuGuild {
    roles: { cache: { get(id: string): { id: string; managed: boolean } | undefined } };
    members: { me: BotMember | null };
    channels: {
        cache: {
            get(id: string):
                | {
                      isSendable(): boolean;
                      send?(options: {
                          content: string;
                          components: ActionRowBuilder<ButtonBuilder>[];
                      }): Promise<unknown>;
                  }
                | undefined;
        };
    };
}

export interface DegeneralMenuInteraction extends MenuInteraction {
    guild: DegeneralMenuGuild | null;
}

/** Why the bot could not give the role out, in plain words; empty when it looks fine. */
function roleProblems(guild: DegeneralMenuGuild, roleId: string): string[] {
    const me = guild.members.me;

    // Unknown until the guild and the bot's member are cached; skip the warning then.
    if (!me || !guild.roles.cache.get(roleId)) return [];

    const problems: string[] = [];

    if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
        problems.push("⚠️ I'm missing **Manage Roles**.");
    }

    if (me.roles.highest.comparePositionTo(roleId) <= 0) {
        problems.push("⚠️ My highest role must be **above** the Degeneral role.");
    }

    return problems;
}

/** Opens the menu for a guild; used by `/settings degeneral`. */
export function openDegeneralMenu(
    guild: DegeneralMenuGuild | null,
    guildId: string,
    store: Pick<DegeneralStore, "get"> = degeneralStore,
): MenuMessage {
    const settings = store.get(guildId);

    return renderDegeneralMenu(
        settings,
        guild && settings.roleId ? roleProblems(guild, settings.roleId) : [],
    );
}

/** Handles a click in the Degeneral menu: saves what was picked, then draws the menu again. */
export async function handleDegeneralMenu(
    interaction: DegeneralMenuInteraction,
    store: Pick<DegeneralStore, "get" | "update"> = degeneralStore,
): Promise<void> {
    const { guild, guildId } = interaction;

    if (!guild || !guildId) return;

    // Discord already limits a pick to the select's maximum; each list is cut to it regardless.
    const values = interaction.values ?? [];
    const picked = values.slice(0, MAX_PICKED_CHANNELS);
    const notes: string[] = [];
    let deferred = false;

    switch (interaction.customId) {
        case DEGENERAL_MENU_IDS.role: {
            const [roleId] = picked;

            if (roleId === undefined) {
                await store.update(guildId, { roleId: null });
            } else if (roleId === guildId) {
                notes.push("⚠️ @everyone can't be the Degeneral role.");
            } else if (guild.roles.cache.get(roleId)?.managed) {
                notes.push("⚠️ I can't give out a role an integration manages.");
            } else {
                await store.update(guildId, { roleId });
            }

            break;
        }
        case DEGENERAL_MENU_IDS.ignoreRoles:
            if (values.includes(guildId)) {
                notes.push("⚠️ @everyone can't be ignored: that would block everyone.");
            } else {
                await store.update(guildId, { ignoredRoles: values.slice(0, MAX_PICKED_ROLES) });
            }

            break;
        case DEGENERAL_MENU_IDS.ignore:
            await store.update(guildId, { ignored: picked });
            break;
        case DEGENERAL_MENU_IDS.toggle:
            await store.update(guildId, { enabled: !store.get(guildId).enabled });
            break;
        case DEGENERAL_MENU_IDS.panel: {
            // Posting is a request to Discord, which can outlast the three seconds an answer gets.
            await interaction.deferUpdate();
            deferred = true;
            notes.push(await postPanel(guild, picked[0]));
            break;
        }
        default:
            return;
    }

    const settings = store.get(guildId);
    const message = renderDegeneralMenu(settings, [
        ...notes,
        ...(settings.roleId ? roleProblems(guild, settings.roleId) : []),
    ]);

    await (deferred ? interaction.editReply(message) : interaction.update(message));
}

async function postPanel(
    guild: DegeneralMenuGuild,
    channelId: string | undefined,
): Promise<string> {
    const channel = channelId ? guild.channels.cache.get(channelId) : undefined;

    if (!channelId || !channel?.isSendable() || !channel.send) {
        return "⚠️ I can't post in that channel.";
    }

    try {
        await channel.send({
            content: DEGENERAL_CONFIG.panel,
            components: [enterRow()],
        });
    } catch (error) {
        Logena.error(
            `Could not post the Degeneral panel in ${channelId}: ${error instanceof Error ? error.message : String(error)}`,
        );

        return `⚠️ Can't post in <#${channelId}>: I need **View Channel** and **Send Messages**.`;
    }

    return `✅ Posted in <#${channelId}>.`;
}
