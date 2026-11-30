import { readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

type ChannelsByGuild = Map<string, Set<string>>;

/**
 * Per-guild set of channels whose messages are always deleted, persisted as
 * JSON (`{ "<guildId>": ["<channelId>", ...] }`).
 *
 * Mutations are serialized and written to disk before they become visible, so
 * a failed write leaves the in-memory state untouched.
 */
export class AutoDeleteStore {
    readonly #file: string;
    #channels: ChannelsByGuild;
    #queue: Promise<unknown> = Promise.resolve();

    /** Throws when the file exists but is unreadable or malformed, so bad data is never overwritten. */
    constructor(file: string) {
        this.#file = file;
        this.#channels = readChannels(file);
    }

    has(guildId: string, channelId: string): boolean {
        return this.#channels.get(guildId)?.has(channelId) ?? false;
    }

    list(guildId: string): string[] {
        return [...(this.#channels.get(guildId) ?? [])];
    }

    /** Makes `channelIds` exactly the guild's auto-delete channels. */
    set(guildId: string, channelIds: readonly string[]): Promise<void> {
        return this.#exclusive(async () => {
            const next = clone(this.#channels);

            if (channelIds.length === 0) {
                next.delete(guildId);
            } else {
                next.set(guildId, new Set(channelIds));
            }

            await this.#commit(next);
        });
    }

    #exclusive<T>(task: () => Promise<T>): Promise<T> {
        const run = this.#queue.then(task);

        this.#queue = run.catch(() => undefined);

        return run;
    }

    async #commit(next: ChannelsByGuild): Promise<void> {
        const data: Record<string, string[]> = {};

        for (const [guildId, channels] of next) data[guildId] = [...channels];

        const temporary = `${this.#file}.tmp`;

        await mkdir(dirname(this.#file), { recursive: true });
        await writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`);
        await rename(temporary, this.#file);

        this.#channels = next;
    }
}

function clone(channels: ChannelsByGuild): ChannelsByGuild {
    return new Map([...channels].map(([guildId, set]) => [guildId, new Set(set)]));
}

function readChannels(file: string): ChannelsByGuild {
    let raw: string;

    try {
        raw = readFileSync(file, "utf8");
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            return new Map();
        }

        throw error;
    }

    const data: unknown = JSON.parse(raw);

    if (typeof data !== "object" || data === null || Array.isArray(data)) {
        throw new Error(`Invalid auto-delete data in ${file}`);
    }

    const channels: ChannelsByGuild = new Map();

    for (const [guildId, ids] of Object.entries(data)) {
        if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
            throw new Error(`Invalid auto-delete data in ${file}`);
        }

        if (ids.length > 0) channels.set(guildId, new Set(ids));
    }

    return channels;
}

/** Shared by the settings command and the message handler. */
export const autoDeleteStore = new AutoDeleteStore(
    join(process.env.DATA_DIR || "data", "auto-delete.json"),
);
