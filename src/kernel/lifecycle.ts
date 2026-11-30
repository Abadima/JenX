import { Logena } from "logena";

export interface LifecycleOptions {
    /** Releases the Discord connection and timers; called once, after in-flight work drains. */
    close: () => unknown;
    /** Longest wait for in-flight handlers before closing anyway. */
    drainMs?: number;
    /** Longest wait for `close` before exiting anyway. */
    closeMs?: number;
    /** Defaults to `process.exit`; replaced in tests. */
    exit?: (code: number) => void;
}

/** The part of `process` that `listen` needs; replaced in tests. */
export type SignalSource = Pick<NodeJS.Process, "on">;

/**
 * Docker waits 10s after SIGTERM before SIGKILL, so the defaults add up to
 * less than that: drain handlers, then leave the gateway cleanly.
 */
const DEFAULT_DRAIN_MS = 5_000;
const DEFAULT_CLOSE_MS = 3_000;

/**
 * Owns how the process ends. Event handlers are tracked while they run; a
 * shutdown stops new ones from starting, waits for the running ones (so a
 * reply or a settings write is not cut off), closes Discord, then exits.
 */
export class Lifecycle {
    readonly #tasks = new Set<Promise<unknown>>();
    readonly #close: () => unknown;
    readonly #drainMs: number;
    readonly #closeMs: number;
    readonly #exit: (code: number) => void;
    #stopping: Promise<void> | undefined;

    constructor(options: LifecycleOptions) {
        this.#close = options.close;
        this.#drainMs = options.drainMs ?? DEFAULT_DRAIN_MS;
        this.#closeMs = options.closeMs ?? DEFAULT_CLOSE_MS;
        this.#exit = options.exit ?? ((code) => process.exit(code));
    }

    /** True once a shutdown has begun; new work should not start. */
    get stopping(): boolean {
        return this.#stopping !== undefined;
    }

    /** Registers running work that a shutdown waits for. `task` must not reject. */
    track(task: Promise<unknown>): void {
        const done = (): void => {
            this.#tasks.delete(task);
        };

        this.#tasks.add(task);
        task.then(done, done);
    }

    /** Shuts down once; later calls share the first one. Resolves after `exit` was called. */
    stop(code = 0): Promise<void> {
        this.#stopping ??= this.#shutDown(code);

        return this.#stopping;
    }

    /**
     * Stops on SIGINT/SIGTERM (a second signal forces the exit) and on a crash,
     * so Discord sees a normal disconnect instead of a dropped connection.
     */
    listen(source: SignalSource = process): void {
        for (const signal of ["SIGINT", "SIGTERM"] as const) {
            source.on(signal, () => {
                if (this.stopping) {
                    Logena.warn(`Received ${signal} again, exiting now`);
                    this.#exit(1);

                    return;
                }

                Logena.info(`Received ${signal}, shutting down`);
                void this.stop();
            });
        }

        source.on("uncaughtException", (error) => {
            Logena.error(`Uncaught exception: ${describe(error)}`);
            void this.stop(1);
        });

        source.on("unhandledRejection", (reason) => {
            Logena.error(`Unhandled rejection: ${describe(reason)}`);
            void this.stop(1);
        });
    }

    async #shutDown(code: number): Promise<void> {
        let exitCode = code;

        try {
            if (!(await within(this.#drain(), this.#drainMs))) {
                Logena.warn(
                    `${this.#tasks.size} handler(s) still running after ${this.#drainMs}ms, closing anyway`,
                );
            }

            if (!(await within(Promise.resolve(this.#close()), this.#closeMs))) {
                Logena.error(`Closing took longer than ${this.#closeMs}ms`);
                exitCode = 1;
            }
        } catch (error) {
            Logena.error(`Shutdown failed: ${describe(error)}`);
            exitCode = 1;
        }

        this.#exit(exitCode);
    }

    async #drain(): Promise<void> {
        while (this.#tasks.size > 0) {
            await Promise.allSettled(this.#tasks);
        }
    }
}

/** Resolves `true` when `task` finished first and `false` when `ms` ran out; rejects with `task`. */
async function within(task: Promise<unknown>, ms: number): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
        return await Promise.race([
            task.then(() => true),
            new Promise<boolean>((resolve) => {
                timer = setTimeout(() => resolve(false), ms);
            }),
        ]);
    } finally {
        clearTimeout(timer);
    }
}

function describe(error: unknown): string {
    return error instanceof Error ? (error.stack ?? error.message) : String(error);
}
