import { RESTJSONErrorCodes } from "discord.js";

import { autoDeleteStore, type AutoDeleteStore } from "../../features/auto-delete/store.js";

/** Helper module: loaded by ./index.ts, not registered as its own listener. */
export const event = false;

/** The parts of a Discord message this handler uses, so it can be tested without a client. */
export interface AutoDeleteMessage {
    id: string;
    guildId: string | null;
    channelId: string;
    author: { id: string };
    delete(): Promise<unknown>;
}

/**
 * Deletes every message sent in a channel configured with `/settings
 * auto-delete`, whoever sent it. The bot's own messages are the only
 * exception, otherwise its replies would vanish too.
 *
 * Resolves `true` when the message is gone, so callers stop handling it.
 */
export async function handleAutoDelete(
    message: AutoDeleteMessage,
    botUserId: string,
    store: Pick<AutoDeleteStore, "has"> = autoDeleteStore,
): Promise<boolean> {
    if (message.guildId === null) return false;
    if (message.author.id === botUserId) return false;
    if (!store.has(message.guildId, message.channelId)) return false;

    try {
        await message.delete();
    } catch (error) {
        // Someone else (a moderator, another bot) got there first.
        if (errorCode(error) === RESTJSONErrorCodes.UnknownMessage) return true;

        throw new Error(
            `Could not auto-delete message ${message.id} in channel ${message.channelId}: ${error instanceof Error ? error.message : String(error)}`,
            { cause: error },
        );
    }

    return true;
}

function errorCode(error: unknown): unknown {
    return typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
}
