import type { Guild } from "discord.js";

const WEBHOOK_NAME = "JenX uwu";

/** What the delivery uses of a Discord webhook. */
export interface WebhookLike {
    channelId: string | null;
    edit(options: { channel: string }): Promise<unknown>;
    send(options: {
        content: string;
        username: string;
        avatarURL: string;
        allowedMentions: { parse: [] };
        threadId?: string;
    }): Promise<unknown>;
}

export interface WebhookProvider {
    /** The bot's uwu webhook in this server, if one exists. */
    find(guild: Guild): Promise<WebhookLike | undefined>;
    create(guild: Guild, channelId: string): Promise<WebhookLike>;
}

/** Who the message appears to come from. */
export interface Speaker {
    username: string;
    avatarURL: string;
}

/** Where it goes: a channel, or a thread inside one. */
export interface Target {
    channelId: string;
    threadId?: string;
}

export interface UwuDelivery {
    post(guild: Guild, target: Target, as: Speaker, content: string): Promise<void>;
}

/**
 * One webhook per server, moved to whichever channel the next message belongs
 * to. A webhook can only post in its own channel (a thread goes through its
 * parent), so the move costs an extra call on every channel change. Posts are
 * queued per server because a move and a send must not interleave.
 */
export class RelocatingWebhook implements UwuDelivery {
    readonly #provider: WebhookProvider;
    readonly #hooks = new Map<string, WebhookLike>();
    readonly #tails = new Map<string, Promise<void>>();

    constructor(provider: WebhookProvider) {
        this.#provider = provider;
    }

    post(guild: Guild, target: Target, as: Speaker, content: string): Promise<void> {
        // Chained before any await, so posts go out in the order they were asked for.
        const run = (this.#tails.get(guild.id) ?? Promise.resolve()).then(() =>
            this.#deliver(guild, target, as, content),
        );
        const tail = run.catch(() => undefined);

        this.#tails.set(guild.id, tail);
        void tail.then(() => {
            if (this.#tails.get(guild.id) === tail) this.#tails.delete(guild.id);
        });

        return run;
    }

    async #deliver(guild: Guild, target: Target, as: Speaker, content: string): Promise<void> {
        try {
            let hook = this.#hooks.get(guild.id);

            if (!hook) {
                hook =
                    (await this.#provider.find(guild)) ??
                    (await this.#provider.create(guild, target.channelId));
                this.#hooks.set(guild.id, hook);
            }

            if (hook.channelId !== target.channelId) await hook.edit({ channel: target.channelId });

            const options = {
                content,
                username: as.username,
                avatarURL: as.avatarURL,
                allowedMentions: { parse: [] as [] },
            };

            await hook.send(target.threadId ? { ...options, threadId: target.threadId } : options);
        } catch (error) {
            // Deleted or moved by someone else: look it up again next time.
            this.#hooks.delete(guild.id);
            throw error;
        }
    }
}

export const discordWebhooks: WebhookProvider = {
    async find(guild) {
        const botId = guild.client.user.id;
        const hooks = await guild.fetchWebhooks();

        return hooks.find((hook) => hook.owner?.id === botId && hook.name === WEBHOOK_NAME);
    },
    async create(guild, channelId) {
        const channel = await guild.channels.fetch(channelId);

        if (!channel || !("createWebhook" in channel)) {
            throw new Error(`Cannot create a webhook in channel ${channelId}`);
        }

        return channel.createWebhook({ name: WEBHOOK_NAME, reason: "uwu mode" });
    },
};

export const uwuDelivery: UwuDelivery = new RelocatingWebhook(discordWebhooks);
