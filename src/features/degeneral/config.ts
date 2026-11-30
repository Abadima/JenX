/**
 * Everything the Degeneral access flow shows or tunes. The notice is the
 * server's own wording: change it only on purpose (a test pins it).
 */
export const DEGENERAL_CONFIG = {
    title: "Degeneral",
    notice: "By participating in Degeneral, you acknowledge that you are at least 16 years of age and understand that the channel is intended to be a less moderated environment where edgy humor, banter, and provocative jokes may occur. You are expected to communicate your boundaries when something crosses the line for you, whether that means telling someone to stop or telling them to fuck off, depending on the context. However, this does not exempt anyone from complying with Discord's Terms of Service, applicable local laws, or the server's rules. NSFW content remains strictly prohibited.",
    color: 0xed4245,

    /** The agree button only appears after this long, so the notice gets at least a look. */
    readDelayMs: 5_000,

    buttons: {
        enter: "Enter Degeneral",
        agree: "I understand and agree",
    },

    /** Someone without the role who asks for Degeneral (see `request.ts`) gets this, with the button. */
    prompt: "Looking for Degeneral? Read the notice and agree to get access.",
    panel: "Want into Degeneral? Read the notice and agree to get access.",

    /** At most one prompt per channel and per person in these windows. */
    channelCooldownMs: 60_000,
    userCooldownMs: 60 * 60_000,
} as const;

/** Button ids; the handlers are stateless, so panels and prompts survive restarts. */
export const DEGENERAL_IDS = {
    enter: "degeneral:enter",
    agree: "degeneral:agree",
} as const;
