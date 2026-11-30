import { Logena } from "logena";

/** The part of a message the registry needs; anything whose `delete` cleans it up will do. */
export interface Deletable {
    id: string;
    delete(): Promise<unknown>;
}

/** Runs `task` after `ms` and returns a function that cancels it. */
export type Schedule = (task: () => void, ms: number) => () => void;

const realSchedule: Schedule = (task, ms) => {
    const timer = setTimeout(task, ms);

    // A waiting prompt must never keep the process alive; shutdown deletes it anyway.
    timer.unref();

    return () => clearTimeout(timer);
};

/** Most prompts held at once, whatever the features ask for. */
const MAX_PENDING = 100;

const UNKNOWN_MESSAGE = 10008;

/** The message is already gone: nothing to do, and not worth a warning. */
export const isUnknownMessage = (error: unknown): boolean =>
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === UNKNOWN_MESSAGE;

async function deleteQuietly(message: Deletable): Promise<void> {
    try {
        await message.delete();
    } catch (error) {
        if (isUnknownMessage(error)) return;

        Logena.warn(
            `Could not delete prompt ${message.id}: ${error instanceof Error ? error.message : String(error)}`,
        );
    }
}

/**
 * Every short-lived message the bot posts that should not linger in a channel
 * (a "looking for X?" prompt, a questionnaire) is registered here with how
 * long it may stay. It is deleted when that time is up, sooner when its
 * feature is done with it (`release`, then deleting it itself), and all at
 * once at shutdown (`clear`), since a timer that dies with the process would
 * leave its message behind. Shutdown needs one call, however many features
 * keep prompts here.
 *
 * It holds only waiting prompts. Each leaves when its own timer fires, and a
 * hard cap bounds the rest. Timers are per prompt and `unref`'d, so nothing
 * wakes the process while the registry is idle (a periodic sweep would).
 */
export class PendingPrompts {
    readonly #pending = new Map<string, { message: Deletable; cancel: () => void }>();
    readonly #schedule: Schedule;
    readonly #maxPending: number;

    constructor(schedule: Schedule = realSchedule, maxPending: number = MAX_PENDING) {
        this.#schedule = schedule;
        this.#maxPending = maxPending;
    }

    /** How many prompts are waiting. */
    get size(): number {
        return this.#pending.size;
    }

    /** Deletes the message after `lifetimeMs`, unless it is released or deleted sooner. */
    keep(message: Deletable, lifetimeMs: number): void {
        // Keeping the same message again replaces its timer instead of adding a second.
        this.release(message.id);

        // Past the cap the oldest goes now (a Map keeps insertion order).
        if (this.#pending.size >= this.#maxPending) {
            const oldest = this.#pending.keys().next().value;

            if (oldest !== undefined) void this.#remove(oldest);
        }

        const cancel = this.#schedule(() => void this.#remove(message.id), lifetimeMs);

        this.#pending.set(message.id, { message, cancel });
    }

    /** Stops waiting for a prompt that something else is deleting. */
    release(id: string): void {
        this.#pending.get(id)?.cancel();
        this.#pending.delete(id);
    }

    /**
     * Deletes every waiting prompt now. Gives up after `maxMs` so a slow
     * Discord cannot hold up the shutdown that is waiting for this.
     */
    async clear(maxMs = 1_500): Promise<void> {
        const waiting = [...this.#pending.keys()].map((id) => this.#remove(id));

        if (waiting.length === 0) return;

        let timer: ReturnType<typeof setTimeout> | undefined;

        try {
            await Promise.race([
                Promise.all(waiting),
                new Promise<void>((resolve) => {
                    timer = setTimeout(resolve, maxMs);
                }),
            ]);
        } finally {
            clearTimeout(timer);
        }
    }

    async #remove(id: string): Promise<void> {
        const entry = this.#pending.get(id);

        if (!entry) return;

        this.release(id);
        await deleteQuietly(entry.message);
    }
}

/** The one registry every feature keeps its prompts in; `bot.ts` clears it at shutdown. */
export const pendingPrompts = new PendingPrompts();
