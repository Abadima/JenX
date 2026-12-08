import { readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

type UsersByFeature = Map<string, Set<string>>;

/**
 * Who opted out of what, persisted as JSON (`{ "<feature>": ["<userId>", ...] }`).
 * One short id per person who chose to opt out, and nothing else.
 *
 * Mutations are serialized and written to disk before they become visible, so
 * a failed write leaves the in-memory state untouched.
 */
export class OptStore {
    readonly #file: string;
    #users: UsersByFeature;
    #queue: Promise<unknown> = Promise.resolve();

    /** Throws when the file exists but is unreadable or malformed, so bad data is never overwritten. */
    constructor(file: string) {
        this.#file = file;
        this.#users = readUsers(file);
    }

    isOut(feature: string, userId: string): boolean {
        return this.#users.get(feature)?.has(userId) ?? false;
    }

    setOut(feature: string, userId: string, out: boolean): Promise<void> {
        return this.#exclusive(async () => {
            const next = clone(this.#users);
            const users = next.get(feature) ?? new Set<string>();

            if (out) users.add(userId);
            else users.delete(userId);

            if (users.size === 0) next.delete(feature);
            else next.set(feature, users);

            await this.#commit(next);
        });
    }

    #exclusive<T>(task: () => Promise<T>): Promise<T> {
        const run = this.#queue.then(task);

        this.#queue = run.catch(() => undefined);

        return run;
    }

    async #commit(next: UsersByFeature): Promise<void> {
        const data: Record<string, string[]> = {};

        for (const [feature, users] of next) data[feature] = [...users];

        const temporary = `${this.#file}.tmp`;

        await mkdir(dirname(this.#file), { recursive: true });
        await writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`);
        await rename(temporary, this.#file);

        this.#users = next;
    }
}

function clone(users: UsersByFeature): UsersByFeature {
    return new Map([...users].map(([feature, set]) => [feature, new Set(set)]));
}

function readUsers(file: string): UsersByFeature {
    let raw: string;

    try {
        raw = readFileSync(file, "utf8");
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Map();

        throw error;
    }

    const data: unknown = JSON.parse(raw);

    if (typeof data !== "object" || data === null || Array.isArray(data)) {
        throw new Error(`Invalid opt-out data in ${file}`);
    }

    const users: UsersByFeature = new Map();

    for (const [feature, ids] of Object.entries(data)) {
        if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
            throw new Error(`Invalid opt-out data in ${file}`);
        }

        if (ids.length > 0) users.set(feature, new Set(ids));
    }

    return users;
}

export const optStore = new OptStore(join(process.env.DATA_DIR || "data", "opt-out.json"));
