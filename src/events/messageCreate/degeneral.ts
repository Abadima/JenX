import type { ActionRowBuilder, ButtonBuilder } from "discord.js";

import { DEGENERAL_CONFIG } from "../../features/degeneral/config.js";
import { enterRow, hasAnyRole, hasRole, type RoleHolder } from "../../features/degeneral/flow.js";
import { matchDegeneralRequest } from "../../features/degeneral/request.js";
import {
    degeneralStore,
    type DegeneralSettings,
    type DegeneralStore,
} from "../../features/degeneral/store.js";
import { ChannelCooldown } from "../../features/message-assistant/cooldown.js";
import { pendingPrompts, type Deletable, type PendingPrompts } from "../../kernel/prompts.js";

/** Helper module: loaded by ./index.ts, not registered as its own listener. */
export const event = false;

/** The parts of a Discord message this handler uses, so it can be tested without a client. */
export interface DegeneralMessage {
    content: string;
    guildId: string | null;
    channelId: string;
    /** For a thread, the channel it belongs to; ignoring a channel covers its threads. */
    channel: { isThread(): boolean; parentId?: string | null } | null;
    author: { id: string };
    guild: {
        members: { fetch(userId: string): Promise<NonNullable<RoleHolder>> };
    } | null;
    reply(options: {
        content: string;
        components: ActionRowBuilder<ButtonBuilder>[];
        allowedMentions: { repliedUser: false };
    }): Promise<Deletable>;
}

/**
 * The cooldown class only keys on strings, so it serves people as well as
 * channels. `users` holds who was just prompted; `members` holds who has the
 * role (or an ignored one), so they are not looked up on every ask.
 */
export interface DegeneralCooldowns {
    channels: ChannelCooldown;
    users: ChannelCooldown;
    members: ChannelCooldown;
}

const defaultCooldowns: DegeneralCooldowns = {
    channels: new ChannelCooldown(DEGENERAL_CONFIG.channelCooldownMs),
    users: new ChannelCooldown(DEGENERAL_CONFIG.userCooldownMs),
    members: new ChannelCooldown(DEGENERAL_CONFIG.memberMemoryMs),
};

function isIgnored(settings: DegeneralSettings, message: DegeneralMessage): boolean {
    if (settings.ignored.includes(message.channelId)) return true;

    const parentId = message.channel?.isThread() ? message.channel.parentId : null;

    return parentId != null && settings.ignored.includes(parentId);
}

/**
 * Points someone without the role at the Enter button when they ask how to get
 * into Degeneral ("where did degeneral go", "how do i get into degeneral"),
 * using the same matcher engine as the AnimeX link assistant; merely mentioning
 * it is not an ask.
 *
 * It does as little as possible, cheapest check first: nothing happens while
 * Degeneral is off or has no role, in ignored channels, or for messages that
 * are not asks. Only then does it spend a lookup, and a person found to have
 * the role is remembered for an hour, so a member asking in their own channel
 * costs one lookup an hour, not one per message. At most one prompt per
 * channel per 30 seconds and one per person per 15 seconds.
 *
 * Resolves `true` when it replied.
 */
export async function handleDegeneralMention(
    message: DegeneralMessage,
    store: Pick<DegeneralStore, "get"> = degeneralStore,
    cooldowns: DegeneralCooldowns = defaultCooldowns,
    prompts: Pick<PendingPrompts, "keep"> = pendingPrompts,
): Promise<boolean> {
    if (message.guildId === null || !message.guild) return false;

    const settings = store.get(message.guildId);
    const { roleId } = settings;

    if (!roleId || !settings.enabled) return false;
    if (isIgnored(settings, message)) return false;
    if (!matchDegeneralRequest(message.content).matched) return false;

    const now = Date.now();
    const asker = message.author.id;

    // A known member costs nothing: no reservation, no lookup.
    if (!cooldowns.members.claim(asker, now)) return false;

    if (!cooldowns.channels.claim(message.channelId, now)) {
        cooldowns.members.release(asker);
        return false;
    }

    if (!cooldowns.users.claim(asker, now)) {
        cooldowns.members.release(asker);
        cooldowns.channels.release(message.channelId);
        return false;
    }

    const release = (): void => {
        cooldowns.members.release(asker);
        cooldowns.channels.release(message.channelId);
        cooldowns.users.release(asker);
    };

    try {
        // The member cache is off on purpose, so ask Discord who this is.
        const member = await message.guild.members.fetch(message.author.id);

        if (hasRole(member, roleId) || hasAnyRole(member, settings.ignoredRoles)) {
            // Already in, or never to be let in: nobody was prompted, so the channel
            // stays free; the person is remembered so they are not looked up again.
            cooldowns.channels.release(message.channelId);
            cooldowns.users.release(asker);
            cooldowns.members.confirm(asker, Date.now());

            return false;
        }

        const prompt = await message.reply({
            content: DEGENERAL_CONFIG.prompt,
            components: [enterRow(message.author.id)],
            allowedMentions: { repliedUser: false },
        });

        // It cleans up after itself: deleted when the asker is done, after a while, or at shutdown.
        prompts.keep(prompt, DEGENERAL_CONFIG.promptLifetimeMs);
    } catch (error) {
        release();
        throw error;
    }

    const repliedAt = Date.now();

    cooldowns.members.release(asker);
    cooldowns.channels.confirm(message.channelId, repliedAt);
    cooldowns.users.confirm(asker, repliedAt);

    return true;
}
