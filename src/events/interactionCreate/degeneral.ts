import type { Interaction } from "discord.js";

import { parseDegeneralId } from "../../features/degeneral/config.js";
import { agreeToDegeneral, enterDegeneral } from "../../features/degeneral/flow.js";

export const name = "interactionCreate";
export const once = false;

/** The two buttons of the Degeneral access flow; anything else is someone else's. */
export async function execute(interaction: Interaction): Promise<void> {
    if (!interaction.isButton()) return;

    switch (parseDegeneralId(interaction.customId)?.action) {
        case "enter":
            await enterDegeneral(interaction);
            return;
        case "agree":
            await agreeToDegeneral(interaction);
            return;
        default:
            return;
    }
}
