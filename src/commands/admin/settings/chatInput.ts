import type { ChatInputCommandInteraction } from "discord.js";
import {
    InteractionContextType,
    MessageFlags,
    PermissionFlagsBits,
    SlashCommandBuilder,
} from "discord.js";
import { Logena } from "logena";

import { openAutoDeleteMenu } from "../../../features/auto-delete/menu.js";
import { openDegeneralMenu } from "../../../features/degeneral/menu.js";
import { ephemeral } from "../../../features/settings/menu.js";
import { command } from "./index.js";

// Administrator is only the default: server admins can re-scope the command
// under Server Settings > Integrations.
export const data = new SlashCommandBuilder()
    .setName(command.name)
    .setDescription(command.description)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((subcommand) =>
        subcommand
            .setName("degeneral")
            .setDescription(
                "Set up Degeneral access: the role, ignored channels and the join button.",
            ),
    )
    .addSubcommand((subcommand) =>
        subcommand
            .setName("auto-delete")
            .setDescription("Choose the channels where every message is deleted."),
    );

/**
 * Each subcommand opens an interactive menu (a private Components V2 message).
 * Picking something in it saves it; the clicks are handled by
 * `events/interactionCreate/settings.ts`.
 */
export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!interaction.inGuild()) {
        await interaction.reply({
            content: "This command only works in a server.",
            flags: MessageFlags.Ephemeral,
        });
        return;
    }

    try {
        switch (interaction.options.getSubcommand()) {
            case "degeneral":
                await interaction.reply(
                    ephemeral(openDegeneralMenu(interaction.guild, interaction.guildId)),
                );
                return;
            case "auto-delete":
                await interaction.reply(
                    ephemeral(openAutoDeleteMenu(interaction.guild, interaction.guildId)),
                );
                return;
            default:
                await interaction.reply({
                    content: "That setting no longer exists.",
                    flags: MessageFlags.Ephemeral,
                });
        }
    } catch (error) {
        Logena.error(
            `Settings command failed: ${error instanceof Error ? error.message : String(error)}`,
        );

        if (!interaction.replied && !interaction.deferred) {
            await interaction.reply({
                content: "Something went wrong opening that menu. Please try again.",
                flags: MessageFlags.Ephemeral,
            });
        }
    }
}
