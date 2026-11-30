import { MessageFlags, TextDisplayBuilder, type ContainerBuilder } from "discord.js";

/**
 * Shared pieces of the `/settings` menus.
 *
 * A menu is one Components V2 message. It holds no state of its own: every
 * control's custom id says what it is for (`settings:<area>:<action>`), the
 * value is whatever the admin just picked, and the menu is drawn again from
 * the store after each change. So menus survive restarts and nothing has to
 * remember which message is which.
 */

export const MENU_PREFIX = "settings:";

/**
 * The most channels any setting holds. A server has no need for more, and a
 * short list keeps the menus (and what a mistake can touch) small.
 */
export const MAX_PICKED_CHANNELS = 5;

/** Same reasoning for roles. */
export const MAX_PICKED_ROLES = 5;

/**
 * A line for the menu when a saved list is longer than the limit (it was saved
 * when more were allowed). Discord rejects a select whose pre-selected values
 * exceed its maximum, so the menu shows only the first few; it says so rather
 * than hiding the rest, and anything else keeps working until the list is edited.
 */
export const overLimitNote = (count: number, noun: "channels" | "roles" = "channels"): string[] => {
    const limit = noun === "roles" ? MAX_PICKED_ROLES : MAX_PICKED_CHANNELS;

    return count > limit
        ? [
              `⚠️ ${count} ${noun} saved; only the first ${limit} are shown. Picking replaces them all.`,
          ]
        : [];
};

export const menuId = (area: string, action: string): string => `${MENU_PREFIX}${area}:${action}`;

/** A Components V2 message with one container; what `update` and `editReply` take. */
export interface MenuMessage {
    components: ContainerBuilder[];
    flags: MessageFlags.IsComponentsV2;
}

export const menuMessage = (container: ContainerBuilder): MenuMessage => ({
    components: [container],
    flags: MessageFlags.IsComponentsV2,
});

/** The first time a menu is shown: private to whoever opened it. */
export const ephemeral = (message: MenuMessage) => ({
    components: message.components,
    flags: message.flags | MessageFlags.Ephemeral,
});

export const text = (content: string): TextDisplayBuilder =>
    new TextDisplayBuilder().setContent(content);

/** The parts of a menu click the handlers use, so they can be tested without a client. */
export interface MenuInteraction {
    customId: string;
    guildId: string | null;
    /** What was picked; only select menus have it. */
    values?: readonly string[];
    update(options: MenuMessage): Promise<unknown>;
    deferUpdate(): Promise<unknown>;
    editReply(options: MenuMessage): Promise<unknown>;
}

/** What the bot's own member can say about its permissions, as the menus use it. */
export interface BotMember {
    permissions: { has(permission: bigint): boolean };
    roles: { highest: { comparePositionTo(role: string): number } };
    permissionsIn(channel: string): { missing(permissions: readonly bigint[]): readonly string[] };
}

/** `ManageMessages` -> `Manage Messages`. */
export const humanize = (permission: string): string =>
    permission.replace(/([a-z])([A-Z])/g, "$1 $2");
