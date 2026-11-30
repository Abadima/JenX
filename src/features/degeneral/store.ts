import { readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export interface DegeneralSettings {
    /** The role handed out; unset until an admin picks one. */
    readonly roleId?: string;
    /** Off keeps the settings but stops the prompt and the buttons. */
    readonly enabled: boolean;
    /** Channels (and their threads) where nobody is asked for Degeneral. */
    readonly ignored: readonly string[];
    /** People with any of these roles can never get access through the bot. */
    readonly ignoredRoles: readonly string[];
}

/** What `update` may change; `roleId: null` clears the role. */
export interface DegeneralChanges {
    roleId?: string | null;
    enabled?: boolean;
    ignored?: readonly string[];
    ignoredRoles?: readonly string[];
}

const DEFAULTS: DegeneralSettings = { enabled: true, ignored: [], ignoredRoles: [] };

type SettingsByGuild = Map<string, DegeneralSettings>;

/**
 * Each guild's Degeneral settings, persisted as JSON. Only what differs from
 * the defaults is written (`{ "<guildId>": { "roleId": "...", "enabled": false,
 * "ignored": ["..."], "ignoredRoles": ["..."] } }`), and a guild with nothing set has no entry.
 *
 * Same rules as the auto-delete store: mutations are serialized and written to
 * disk before they become visible, so a failed write changes nothing.
 */
export class DegeneralStore {
    readonly #file: string;
    #settings: SettingsByGuild;
    #queue: Promise<unknown> = Promise.resolve();

    /** Throws when the file exists but is unreadable or malformed, so bad data is never overwritten. */
    constructor(file: string) {
        this.#file = file;
        this.#settings = readSettings(file);
    }

    /** Never undefined: a guild nobody configured has the defaults. */
    get(guildId: string): DegeneralSettings {
        return this.#settings.get(guildId) ?? DEFAULTS;
    }

    /** Applies the changes and resolves to the settings as they are now. */
    update(guildId: string, changes: DegeneralChanges): Promise<DegeneralSettings> {
        return this.#exclusive(async () => {
            const current = this.get(guildId);
            const roleId = changes.roleId === undefined ? current.roleId : changes.roleId;
            const next: DegeneralSettings = {
                ...(roleId ? { roleId } : {}),
                enabled: changes.enabled ?? current.enabled,
                ignored: [...new Set(changes.ignored ?? current.ignored)],
                ignoredRoles: [...new Set(changes.ignoredRoles ?? current.ignoredRoles)],
            };
            const settings = new Map(this.#settings);

            if (isDefault(next)) {
                settings.delete(guildId);
            } else {
                settings.set(guildId, next);
            }

            await this.#commit(settings);

            return next;
        });
    }

    #exclusive<T>(task: () => Promise<T>): Promise<T> {
        const run = this.#queue.then(task);

        this.#queue = run.catch(() => undefined);

        return run;
    }

    async #commit(next: SettingsByGuild): Promise<void> {
        const data: Record<string, unknown> = {};

        for (const [guildId, settings] of next) {
            data[guildId] = {
                ...(settings.roleId ? { roleId: settings.roleId } : {}),
                ...(settings.enabled ? {} : { enabled: false }),
                ...(settings.ignored.length ? { ignored: settings.ignored } : {}),
                ...(settings.ignoredRoles.length ? { ignoredRoles: settings.ignoredRoles } : {}),
            };
        }

        const temporary = `${this.#file}.tmp`;

        await mkdir(dirname(this.#file), { recursive: true });
        await writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`);
        await rename(temporary, this.#file);

        this.#settings = next;
    }
}

function isDefault(settings: DegeneralSettings): boolean {
    return (
        settings.roleId === undefined &&
        settings.enabled &&
        settings.ignored.length === 0 &&
        settings.ignoredRoles.length === 0
    );
}

function readSettings(file: string): SettingsByGuild {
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
        throw new Error(`Invalid degeneral data in ${file}`);
    }

    const settings: SettingsByGuild = new Map();

    for (const [guildId, entry] of Object.entries(data)) {
        const parsed = parseEntry(entry);

        if (!parsed) throw new Error(`Invalid degeneral data in ${file}`);

        if (!isDefault(parsed)) settings.set(guildId, parsed);
    }

    return settings;
}

function parseEntry(entry: unknown): DegeneralSettings | undefined {
    // The first version stored just the role id.
    if (typeof entry === "string") return { roleId: entry, ...DEFAULTS };

    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
        return undefined;
    }

    const { roleId, enabled, ignored, ignoredRoles } = entry as Record<string, unknown>;

    if (roleId !== undefined && typeof roleId !== "string") return undefined;
    if (enabled !== undefined && typeof enabled !== "boolean") return undefined;

    if (ignored !== undefined && !isIdList(ignored)) return undefined;
    if (ignoredRoles !== undefined && !isIdList(ignoredRoles)) return undefined;

    return {
        ...(roleId ? { roleId } : {}),
        enabled: enabled ?? true,
        ignored: ignored ?? [],
        ignoredRoles: ignoredRoles ?? [],
    };
}

const isIdList = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((id) => typeof id === "string");

/** Shared by the settings menu, the button handlers and the message prompt. */
export const degeneralStore = new DegeneralStore(
    join(process.env.DATA_DIR || "data", "degeneral.json"),
);
