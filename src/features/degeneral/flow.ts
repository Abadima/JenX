import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    EmbedBuilder,
    MessageFlags,
} from "discord.js";
import { Logena } from "logena";

import { DEGENERAL_CONFIG, DEGENERAL_IDS } from "./config.js";
import { degeneralStore, type DegeneralSettings, type DegeneralStore } from "./store.js";

/** A member as discord.js hands it over: cached (`roles.cache`) or raw from the API (`roles` as ids). */
export type RoleHolder = {
    roles: readonly string[] | { cache: { has(roleId: string): boolean } };
} | null;

type Row = ActionRowBuilder<ButtonBuilder>;

interface ReplyOptions {
    content?: string;
    embeds?: EmbedBuilder[];
    flags: MessageFlags.Ephemeral;
}

interface EditOptions {
    content?: string;
    embeds?: EmbedBuilder[];
    components?: Row[];
}

/** The parts of the "Enter" button click this flow uses, so it can be tested without a client. */
export interface EnterInteraction {
    guildId: string | null;
    member: RoleHolder;
    reply(options: ReplyOptions): Promise<unknown>;
    editReply(options: EditOptions): Promise<unknown>;
}

/** The parts of the "agree" button click this flow uses. */
export interface AgreeInteraction {
    guildId: string | null;
    guild: {
        members: {
            addRole(options: { user: string; role: string; reason: string }): Promise<unknown>;
        };
    } | null;
    member: RoleHolder;
    user: { id: string };
    deferUpdate(): Promise<unknown>;
    editReply(options: EditOptions): Promise<unknown>;
}

export function hasRole(member: RoleHolder, roleId: string): boolean {
    if (!member) return false;

    const { roles } = member;

    return "cache" in roles ? roles.cache.has(roleId) : roles.includes(roleId);
}

export function noticeEmbed(): EmbedBuilder {
    return new EmbedBuilder()
        .setTitle(DEGENERAL_CONFIG.title)
        .setDescription(DEGENERAL_CONFIG.notice)
        .setColor(DEGENERAL_CONFIG.color);
}

/** The button that starts the flow: on the panel and on the reply to a mention. */
export function enterRow(): Row {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(DEGENERAL_IDS.enter)
            .setLabel(DEGENERAL_CONFIG.buttons.enter)
            .setStyle(ButtonStyle.Primary),
    );
}

function agreeRow(): Row {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
            .setCustomId(DEGENERAL_IDS.agree)
            .setLabel(DEGENERAL_CONFIG.buttons.agree)
            .setStyle(ButtonStyle.Success),
    );
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const NOT_SET_UP = "Degeneral access isn't set up on this server yet.";
const CLOSED = "Degeneral access is closed right now.";
const ALREADY_IN = "You already have access to Degeneral.";

/** The role to hand out, or what to tell the person instead. */
function access(settings: DegeneralSettings | undefined): { roleId: string } | { problem: string } {
    if (!settings?.roleId) return { problem: NOT_SET_UP };
    if (!settings.enabled) return { problem: CLOSED };

    return { roleId: settings.roleId };
}

/**
 * Shows the notice only to the person who clicked, and adds the agree button
 * once the read delay has passed. The role is never granted here.
 */
export async function enterDegeneral(
    interaction: EnterInteraction,
    store: Pick<DegeneralStore, "get"> = degeneralStore,
    readDelay: () => Promise<void> = () => wait(DEGENERAL_CONFIG.readDelayMs),
): Promise<void> {
    const open = access(interaction.guildId ? store.get(interaction.guildId) : undefined);

    if ("problem" in open) {
        await interaction.reply({
            content: open.problem,
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    if (hasRole(interaction.member, open.roleId)) {
        await interaction.reply({
            content: ALREADY_IN,
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    await interaction.reply({
        embeds: [noticeEmbed()],
        flags: MessageFlags.Ephemeral,
    });

    await readDelay();

    await interaction.editReply({
        embeds: [noticeEmbed()],
        components: [agreeRow()],
    });
}

/**
 * Grants the role. The role comes from the store, not the button, so a changed
 * or cleared setting applies to notices that are still open.
 */
export async function agreeToDegeneral(
    interaction: AgreeInteraction,
    store: Pick<DegeneralStore, "get"> = degeneralStore,
): Promise<void> {
    await interaction.deferUpdate();

    const guildId = interaction.guildId;
    const open = access(guildId ? store.get(guildId) : undefined);

    if ("problem" in open || !guildId || !interaction.guild) {
        await done(interaction, "problem" in open ? open.problem : NOT_SET_UP);
        return;
    }

    const { roleId } = open;

    if (hasRole(interaction.member, roleId)) {
        await done(interaction, ALREADY_IN);
        return;
    }

    try {
        await interaction.guild.members.addRole({
            user: interaction.user.id,
            role: roleId,
            reason: "Agreed to the Degeneral notice",
        });
    } catch (error) {
        Logena.error(
            `Could not give role ${roleId} to ${interaction.user.id} in ${guildId}: ${error instanceof Error ? error.message : String(error)}`,
        );

        await done(interaction, "I couldn't give you the role. Please let a moderator know.");
        return;
    }

    Logena.info(`${interaction.user.id} agreed to the Degeneral notice in ${guildId}`);

    await done(interaction, `You now have access to Degeneral (<@&${roleId}>).`);
}

/** Replaces the notice with a plain result, so the agree button cannot be pressed twice. */
function done(interaction: AgreeInteraction, content: string): Promise<unknown> {
    return interaction.editReply({ content, embeds: [], components: [] });
}
