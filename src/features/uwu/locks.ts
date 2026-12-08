export interface UwuProfile {
    /** How they appear in this server when they lock themselves. */
    name: string;
    avatarUrl: string;
}

export interface UwuLock extends UwuProfile {
    expiresAt: number;
}

/** Who is in uwu mode, per server. In memory only: a lock is short and nothing in it is worth saving. */
export class UwuLocks {
    readonly #locks = new Map<string, UwuLock>();
    readonly #max: number;

    constructor(max = 500) {
        this.#max = max;
    }

    get size(): number {
        return this.#locks.size;
    }

    start(
        guildId: string,
        userId: string,
        profile: UwuProfile,
        durationMs: number,
        now = Date.now(),
    ): void {
        const key = `${guildId}:${userId}`;

        this.#locks.delete(key);

        if (this.#locks.size >= this.#max) this.#makeRoom(now);

        this.#locks.set(key, { ...profile, expiresAt: now + durationMs });
    }

    get(guildId: string, userId: string, now = Date.now()): UwuLock | undefined {
        const key = `${guildId}:${userId}`;
        const lock = this.#locks.get(key);

        if (lock && lock.expiresAt <= now) {
            this.#locks.delete(key);
            return undefined;
        }

        return lock;
    }

    /** Ends a lock; `true` when there was one still running. */
    stop(guildId: string, userId: string, now = Date.now()): boolean {
        const live = this.get(guildId, userId, now) !== undefined;

        this.#locks.delete(`${guildId}:${userId}`);

        return live;
    }

    /** Ends someone's locks in every server; how many there were. */
    stopAll(userId: string): number {
        let count = 0;

        for (const key of this.#locks.keys()) {
            if (key.endsWith(`:${userId}`)) {
                this.#locks.delete(key);
                count++;
            }
        }

        return count;
    }

    /** Expired locks go first; if none have, the oldest does. */
    #makeRoom(now: number): void {
        for (const [key, lock] of this.#locks) {
            if (lock.expiresAt <= now) this.#locks.delete(key);
        }

        if (this.#locks.size >= this.#max) {
            const oldest = this.#locks.keys().next();

            if (!oldest.done) this.#locks.delete(oldest.value);
        }
    }
}

export const uwuLocks = new UwuLocks();
