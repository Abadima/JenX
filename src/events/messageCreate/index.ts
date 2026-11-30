import type { ClientEvents, Message } from "discord.js";

import { handleAnimeXLinks } from "./animexlinks.js";
import { handleAutoDelete } from "./autodelete.js";
import { handleDegeneralMention } from "./degeneral.js";

export const name = "messageCreate" as keyof ClientEvents;
export const once = false;

/**
 * Event-level orchestration. Errors are logged by the kernel's listener
 * wrapper, so handlers here are allowed to throw.
 */
export async function execute(message: Message): Promise<void> {
    // Runs first and for every author: a deleted message must not be replied to.
    if (await handleAutoDelete(message, message.client.user.id)) return;

    if (message.author.bot || message.webhookId) return;

    // One reply per message: a link answer already covers it.
    if (await handleAnimeXLinks(message)) return;

    await handleDegeneralMention(message);
}
