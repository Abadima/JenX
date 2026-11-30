import type { Interaction } from "discord.js";

import { DEGENERAL_IDS } from "../../features/degeneral/config.js";
import { agreeToDegeneral, enterDegeneral } from "../../features/degeneral/flow.js";

export const name = "interactionCreate";
export const once = false;

/** The two buttons of the Degeneral access flow; anything else is someone else's. */
export async function execute(interaction: Interaction): Promise<void> {
    if (!interaction.isButton()) return;

    switch (interaction.customId) {
        case DEGENERAL_IDS.enter:
            await enterDegeneral(interaction);
            return;
        case DEGENERAL_IDS.agree:
            await agreeToDegeneral(interaction);
            return;
        default:
            return;
    }
}
