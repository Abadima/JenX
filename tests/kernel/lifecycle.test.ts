import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, it } from "node:test";

import { Lifecycle, type LifecycleOptions, type SignalSource } from "../../src/kernel/lifecycle.js";

function setup(options: Partial<LifecycleOptions> = {}) {
    const exits: number[] = [];
    const calls: string[] = [];
    const lifecycle = new Lifecycle({
        close: () => {
            calls.push("close");
        },
        exit: (code) => {
            calls.push("exit");
            exits.push(code);
        },
        ...options,
    });

    return { lifecycle, exits, calls };
}

function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => {
        resolve = done;
    });

    return { promise, resolve };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

describe("Lifecycle.stop", () => {
    it("closes, then exits with the requested code", async () => {
        const { lifecycle, exits, calls } = setup();

        await lifecycle.stop(0);

        assert.deepEqual(calls, ["close", "exit"]);
        assert.deepEqual(exits, [0]);
    });

    it("runs once however many times it is called", async () => {
        const { lifecycle, exits, calls } = setup();

        await Promise.all([lifecycle.stop(), lifecycle.stop(1), lifecycle.stop()]);

        assert.deepEqual(calls, ["close", "exit"]);
        assert.deepEqual(exits, [0]);
    });

    it("reports stopping as soon as it is called", () => {
        const { lifecycle } = setup();

        assert.equal(lifecycle.stopping, false);
        void lifecycle.stop();
        assert.equal(lifecycle.stopping, true);
    });

    it("waits for tracked handlers before closing", async () => {
        const { lifecycle, calls } = setup();
        const handler = deferred();

        lifecycle.track(handler.promise.then(() => void calls.push("handler")));

        const stopped = lifecycle.stop();

        await tick();
        assert.deepEqual(calls, []);

        handler.resolve();
        await stopped;

        assert.deepEqual(calls, ["handler", "close", "exit"]);
    });

    it("closes anyway when a handler outlives the drain window", async () => {
        const { lifecycle, exits, calls } = setup({ drainMs: 10 });

        lifecycle.track(new Promise(() => undefined));
        await lifecycle.stop();

        assert.deepEqual(calls, ["close", "exit"]);
        assert.deepEqual(exits, [0]);
    });

    it("keeps the failure code when close throws", async () => {
        const { lifecycle, exits } = setup({
            close: () => {
                throw new Error("boom");
            },
        });

        await lifecycle.stop(0);

        assert.deepEqual(exits, [1]);
    });

    it("exits with 1 when close never finishes", async () => {
        const { lifecycle, exits } = setup({
            closeMs: 10,
            close: () => new Promise(() => undefined),
        });

        await lifecycle.stop();

        assert.deepEqual(exits, [1]);
    });
});

describe("Lifecycle.listen", () => {
    function listening() {
        const source = new EventEmitter();
        const context = setup();

        context.lifecycle.listen(source as unknown as SignalSource);

        return { source, ...context };
    }

    it("shuts down cleanly on SIGTERM and SIGINT", async () => {
        for (const signal of ["SIGTERM", "SIGINT"]) {
            const { source, lifecycle, exits, calls } = listening();

            source.emit(signal);
            await lifecycle.stop();

            assert.deepEqual(calls, ["close", "exit"], signal);
            assert.deepEqual(exits, [0], signal);
        }
    });

    it("forces the exit on a second signal while shutting down", async () => {
        const { source, lifecycle, exits } = listening();
        const handler = deferred();

        lifecycle.track(handler.promise);
        source.emit("SIGTERM");
        source.emit("SIGTERM");

        assert.deepEqual(exits, [1]);

        handler.resolve();
        await lifecycle.stop();
    });

    it("stops with a failure code on an unhandled rejection", async () => {
        const { source, lifecycle, exits, calls } = listening();

        source.emit("unhandledRejection", new Error("nope"));
        await lifecycle.stop();

        assert.deepEqual(calls, ["close", "exit"]);
        assert.deepEqual(exits, [1]);
    });

    it("stops with a failure code on an uncaught exception", async () => {
        const { source, lifecycle, exits } = listening();

        source.emit("uncaughtException", new Error("nope"));
        await lifecycle.stop();

        assert.deepEqual(exits, [1]);
    });
});
