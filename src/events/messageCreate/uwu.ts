import type { Guild, Message } from "discord.js";

import { uwuDelivery, type UwuDelivery } from "../../features/uwu/delivery.js";
import { uwuLocks, type UwuLocks } from "../../features/uwu/locks.js";
import { uwuify } from "../../features/uwu/uwuify.js";
import { humansOnly } from "../../kernel/pipeline.js";
import { isUnknownMessage } from "../../kernel/prompts.js";

/** Runs with the link answer and the Degeneral prompt: none of them depends on the others. */
export const priority = 20;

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
 * Replaces a locked person's message with its uwu copy, posted as them; the original goes after, so a failed post loses nothing.
 * Leaves what a webhook cannot carry over or that would not fit; resolves `true` when replaced.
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

export const handle = humansOnly((message: Message) => handleUwu(message));
