import type { Guild } from "discord.js";

import { uwuDelivery, type UwuDelivery } from "../../features/uwu/delivery.js";
import { uwuLocks, type UwuLocks } from "../../features/uwu/locks.js";
import { uwuify } from "../../features/uwu/uwuify.js";
import { isUnknownMessage } from "../../kernel/prompts.js";

/** Helper module: loaded by ./index.ts, not registered as its own listener. */
export const event = false;

/** Discord's limit for a message. */
const MAX_LENGTH = 2000;

/** The parts of a Discord message this handler uses, so it can be tested without a client. */
export interface UwuMessage {
    content: string;
    guildId: string | null;
    channelId: string;
    /** For a thread, the channel it belongs to: the webhook posts there. */
    channel: { isThread(): boolean; parentId?: string | null } | null;
    author: { id: string };
    guild: Guild | null;
    attachments: { size: number };
    stickers: { size: number };
    embeds: readonly unknown[];
    delete(): Promise<unknown>;
}

/**
 * Replaces a locked person's message with its uwu version, posted as them.
 * The original goes only after the copy is up, so a failed post loses nothing.
 * Messages a webhook cannot carry over (attachments, stickers, embeds, no
 * text) and ones whose uwu version would not fit are left alone.
 *
 * Resolves `true` when the message was replaced, so callers stop handling it.
 */
export async function handleUwu(
    message: UwuMessage,
    locks: Pick<UwuLocks, "get" | "size"> = uwuLocks,
    delivery: UwuDelivery = uwuDelivery,
): Promise<boolean> {
    if (message.guildId === null || !message.guild || locks.size === 0) return false;

    const lock = locks.get(message.guildId, message.author.id);

    if (!lock) return false;
    if (!message.content) return false;
    if (message.attachments.size || message.stickers.size || message.embeds.length) return false;

    const text = uwuify(message.content);

    if (text.length > MAX_LENGTH) return false;

    const parentId = message.channel?.isThread() ? message.channel.parentId : null;
    const target = parentId
        ? { channelId: parentId, threadId: message.channelId }
        : { channelId: message.channelId };

    await delivery.post(
        message.guild,
        target,
        { username: lock.name, avatarURL: lock.avatarUrl },
        text,
    );

    try {
        await message.delete();
    } catch (error) {
        if (!isUnknownMessage(error)) throw error;
    }

    return true;
}
