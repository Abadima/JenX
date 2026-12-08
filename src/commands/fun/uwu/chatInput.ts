import type { ChatInputCommandInteraction, GuildMember } from "discord.js";
import {
    InteractionContextType,
    MessageFlags,
    PermissionFlagsBits,
    SlashCommandBuilder,
} from "discord.js";

import { optStore, type OptStore } from "../../../features/opt/store.js";
import { humanize } from "../../../features/settings/menu.js";
import { uwuLocks, type UwuLocks } from "../../../features/uwu/locks.js";
import { command } from "./index.js";

const DEFAULT_MINUTES = 10;
const MAX_MINUTES = 60;

/** What the bot needs in the channel to replace someone's message with a copy of theirs. */
const REQUIRED = [PermissionFlagsBits.ManageWebhooks, PermissionFlagsBits.ManageMessages];

// Moderate Members is only the default: server admins can re-scope the command
// under Server Settings > Integrations.
export const data = new SlashCommandBuilder()
    .setName(command.name)
    .setDescription(command.description)
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .setContexts(InteractionContextType.Guild)
    .addSubcommand((subcommand) =>
        subcommand
            .setName("start")
            .setDescription("Everything they say becomes uwu until the time is up.")
            .addUserOption((option) => option.setName("user").setDescription("Who (default: you)."))
            .addIntegerOption((option) =>
                option
                    .setName("minutes")
                    .setDescription(`How long (default ${DEFAULT_MINUTES}, up to ${MAX_MINUTES}).`)
                    .setMinValue(1)
                    .setMaxValue(MAX_MINUTES),
            ),
    )
    .addSubcommand((subcommand) =>
        subcommand
            .setName("stop")
            .setDescription("End uwu mode.")
            .addUserOption((option) =>
                option.setName("user").setDescription("Who (default: you)."),
            ),
    );

const say = (interaction: ChatInputCommandInteraction, content: string) =>
    interaction.reply({ content, flags: MessageFlags.Ephemeral });

const isMember = (member: unknown): member is GuildMember =>
    typeof member === "object" &&
    member !== null &&
    "roles" in member &&
    !Array.isArray(member.roles);

export async function execute(
    interaction: ChatInputCommandInteraction,
    locks: UwuLocks = uwuLocks,
    opts: Pick<OptStore, "isOut"> = optStore,
): Promise<void> {
    if (!interaction.inGuild()) {
        await say(interaction, "This command only works in a server.");
        return;
    }

    const target = interaction.options.getUser("user") ?? interaction.user;
    const self = target.id === interaction.user.id;

    if (interaction.options.getSubcommand() === "stop") {
        const wasLocked = locks.stop(interaction.guildId, target.id);

        await say(
            interaction,
            self
                ? wasLocked
                    ? "Stopped UwU'ing."
                    : "You're not UwU'ing."
                : wasLocked
                  ? `Stopped ${target.displayName}'s UwU'ing.`
                  : `${target.displayName} isn't UwU'ing.`,
        );
        return;
    }

    const missing = interaction.appPermissions?.missing(REQUIRED) ?? [];

    if (missing.length) {
        await say(
            interaction,
            `I need **${missing.map(humanize).join("**, **")}** here before I can do that.`,
        );
        return;
    }

    const minutes = interaction.options.getInteger("minutes") ?? DEFAULT_MINUTES;
    const duration = `${minutes} minute${minutes === 1 ? "" : "s"}`;
    const invoker = interaction.member;
    let who: GuildMember | typeof interaction.user = isMember(invoker) ? invoker : interaction.user;

    if (!self) {
        const member = interaction.options.getMember("user");

        if (target.bot) return void (await say(interaction, "Bots can't UwU."));
        if (!isMember(member)) return void (await say(interaction, "They're not in this server."));
        if (opts.isOut("uwu", target.id)) {
            return void (await say(interaction, `${member.displayName} opted out of UwU'ing.`));
        }

        // The same rule as a timeout: you can only do this to someone below you.
        const owner = interaction.guild?.ownerId;
        const outranks =
            interaction.user.id === owner ||
            (isMember(invoker) &&
                invoker.roles.highest.comparePositionTo(member.roles.highest) > 0);

        if (target.id === owner || !outranks) {
            return void (await say(
                interaction,
                "You can only do that to someone below your top role.",
            ));
        }

        who = member;
    }

    locks.start(
        interaction.guildId,
        target.id,
        { name: who.displayName, avatarUrl: who.displayAvatarURL({ extension: "png", size: 128 }) },
        minutes * 60_000,
    );

    await say(
        interaction,
        self ? `UwU'ing for ${duration}.` : `UwU'ing ${who.displayName} for ${duration}.`,
    );
}
