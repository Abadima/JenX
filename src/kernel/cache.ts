import { type CacheFactory, Options } from "discord.js";

/** Keeps the bot's own user and member cached. */
export function leanCache(botId: () => string | undefined): CacheFactory {
    const keepBot = (entry: { id: string }): boolean => entry.id === botId();

    return Options.cacheWithLimits({
        MessageManager: 0,
        UserManager: { maxSize: 0, keepOverLimit: keepBot },
        GuildMemberManager: { maxSize: 0, keepOverLimit: keepBot },
    });
}
