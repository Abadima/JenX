import { autoDeleteStore, type AutoDeleteStore } from "./store.js";

import {
    ActionRowBuilder,
    ChannelSelectMenuBuilder,
    ChannelType,
    ContainerBuilder,
    PermissionFlagsBits,
} from "discord.js";

import {
    humanize,
    MAX_PICKED_CHANNELS,
    menuId,
    menuMessage,
    overLimitNote,
    text,
    type BotMember,
    type MenuInteraction,
    type MenuMessage,
} from "../settings/menu.js";

export const AUTO_DELETE_MENU_ID = menuId("auto-delete", "channels");

const CHANNEL_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement] as const;

/** What the bot needs in a channel to see and delete other people's messages. */
const REQUIRED = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageMessages];

/** What the menu needs from the guild; a real `Guild` satisfies it. */
export interface AutoDeleteMenuGuild {
    members: { me: BotMember | null };
}

export interface AutoDeleteMenuInteraction extends MenuInteraction {
    guild: AutoDeleteMenuGuild | null;
}

/** One warning per channel the bot could not clean, in plain words. */
function warnings(guild: AutoDeleteMenuGuild | null, channelIds: readonly string[]): string[] {
    const me = guild?.members.me;

    // Unknown until the guild and the bot's member are cached; skip the warnings then.
    if (!me) return [];

    return channelIds.flatMap((id) => {
        const missing = me.permissionsIn(id).missing(REQUIRED).map(humanize);

        return missing.length ? [`⚠️ <#${id}>: missing **${missing.join("**, **")}**.`] : [];
    });
}

/** Draws the menu: the selection is the whole configuration. */
export function renderAutoDeleteMenu(
    channelIds: readonly string[],
    guild: AutoDeleteMenuGuild | null = null,
): MenuMessage {
    const select = new ChannelSelectMenuBuilder()
        .setCustomId(AUTO_DELETE_MENU_ID)
        .setPlaceholder("No channels are cleared")
        .setChannelTypes(...CHANNEL_TYPES)
        .setMinValues(0)
        .setMaxValues(MAX_PICKED_CHANNELS);

    if (channelIds.length) select.setDefaultChannels(channelIds.slice(0, MAX_PICKED_CHANNELS));

    const lines = warnings(guild, channelIds);

    return menuMessage(
        new ContainerBuilder()
            .addTextDisplayComponents(
                text(
                    [
                        "## Auto-delete",
                        `Every new message in the channels you pick (up to ${MAX_PICKED_CHANNELS}) is deleted automatically.`,
                        ...overLimitNote(channelIds.length),
                        ...lines,
                    ].join("\n"),
                ),
            )
            .addActionRowComponents(
                new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(select),
            ),
    );
}

/** Opens the menu for a guild; used by `/settings auto-delete`. */
export function openAutoDeleteMenu(
    guild: AutoDeleteMenuGuild | null,
    guildId: string,
    store: Pick<AutoDeleteStore, "list"> = autoDeleteStore,
): MenuMessage {
    return renderAutoDeleteMenu(store.list(guildId), guild);
}

/** Handles a pick in the menu: what is selected becomes the guild's channels. */
export async function handleAutoDeleteMenu(
    interaction: AutoDeleteMenuInteraction,
    store: Pick<AutoDeleteStore, "list" | "set"> = autoDeleteStore,
): Promise<void> {
    const { guild, guildId } = interaction;

    if (!guildId || interaction.customId !== AUTO_DELETE_MENU_ID) return;

    // Discord already limits a pick to the select's maximum; this keeps the stored list within it regardless.
    await store.set(guildId, (interaction.values ?? []).slice(0, MAX_PICKED_CHANNELS));
    await interaction.update(renderAutoDeleteMenu(store.list(guildId), guild));
}
