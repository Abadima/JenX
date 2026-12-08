import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from "discord.js";
import { InteractionContextType, MessageFlags, SlashCommandBuilder } from "discord.js";

import { OPT_FEATURES, type OptFeature } from "../../../features/opt/features.js";
import { optStore, type OptStore } from "../../../features/opt/store.js";
import { command } from "./index.js";

const choices = Object.entries(OPT_FEATURES).map(([value, { label }]) => ({ name: label, value }));

const withFeature = (subcommand: SlashCommandSubcommandBuilder) =>
    subcommand.addStringOption((option) =>
        option
            .setName("feature")
            .setDescription("What to change.")
            .setRequired(true)
            .addChoices(...choices),
    );

export const data = new SlashCommandBuilder()
    .setName(command.name)
    .setDescription(command.description)
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((subcommand) =>
        withFeature(
            subcommand.setName("in").setDescription("Allow a feature to involve you again."),
        ),
    )
    .addSubcommand((subcommand) =>
        withFeature(subcommand.setName("out").setDescription("Stop a feature from involving you.")),
    );

const say = (interaction: ChatInputCommandInteraction, content: string) =>
    interaction.reply({ content, flags: MessageFlags.Ephemeral });

export async function execute(
    interaction: ChatInputCommandInteraction,
    store: Pick<OptStore, "setOut"> = optStore,
    features: Readonly<Record<string, OptFeature>> = OPT_FEATURES,
): Promise<void> {
    const name = interaction.options.getString("feature", true);

    if (!Object.hasOwn(features, name)) {
        await say(interaction, "I don't know that one.");
        return;
    }

    const feature = features[name]!;
    const out = interaction.options.getSubcommand() === "out";

    await store.setOut(name, interaction.user.id, out);

    if (out) feature.onOut?.(interaction.user.id);

    await say(
        interaction,
        out ? `Opted out of ${feature.label}.` : `Opted in to ${feature.label}.`,
    );
}
