import type { Interaction } from "discord.js";

import { handleAutoDeleteMenu } from "../../features/auto-delete/menu.js";
import { handleDegeneralMenu } from "../../features/degeneral/menu.js";
import { MENU_PREFIX } from "../../features/settings/menu.js";

export const name = "interactionCreate";
export const once = false;

/**
 * Clicks in the `/settings` menus. Every control's custom id is
 * `settings:<area>:<action>`, so the id alone says what it is for and nothing
 * has to be stored about the message it sits on.
 */
export async function execute(interaction: Interaction): Promise<void> {
    if (!interaction.isButton() && !interaction.isAnySelectMenu()) return;
    if (!interaction.customId.startsWith(MENU_PREFIX)) return;

    switch (interaction.customId.slice(MENU_PREFIX.length).split(":")[0]) {
        case "degeneral":
            await handleDegeneralMenu(interaction);
            return;
        case "auto-delete":
            await handleAutoDeleteMenu(interaction);
            return;
        default:
            return;
    }
}
