import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createPipeline, humansOnly } from "../../src/kernel/pipeline.js";

type Seen = string[];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const stage = (name: string, priority: number, result: boolean | Error = false, delayMs = 0) => ({
    name,
    priority,
    handle: async (seen: Seen) => {
        seen.push(`${name}:start`);
        await wait(delayMs);
        seen.push(`${name}:end`);

        if (result instanceof Error) throw result;

        return result;
    },
});

const starts = (seen: Seen) =>
    seen.filter((entry) => entry.endsWith(":start")).map((entry) => entry.split(":")[0]);

describe("createPipeline", () => {
    it("runs lower priorities first, however the stages were given", async () => {
        const seen: Seen = [];
        const run = createPipeline([stage("c", 30), stage("a", 10), stage("b", 20)], () => {});

        await run(seen);

        assert.deepEqual(starts(seen), ["a", "b", "c"]);
    });

    it("runs stages with the same priority at the same time", async () => {
        const seen: Seen = [];
        const run = createPipeline(
            [stage("a", 10, false, 10), stage("b", 10, false, 10)],
            () => {},
        );

        await run(seen);

        assert.deepEqual(seen, ["a:start", "b:start", "a:end", "b:end"]);
    });

    it("waits for a whole priority to finish before starting the next", async () => {
        const seen: Seen = [];
        const run = createPipeline(
            [stage("a", 10, false, 10), stage("b", 10, false, 20), stage("c", 20)],
            () => {},
        );

        await run(seen);

        assert.ok(seen.indexOf("c:start") > seen.indexOf("b:end"));
    });

    it("stops after the first priority where a stage handled the event, but lets that priority finish", async () => {
        const seen: Seen = [];
        const run = createPipeline(
            [stage("a", 10), stage("b", 20, true), stage("c", 20, false, 5), stage("d", 30)],
            () => {},
        );

        await run(seen);

        assert.deepEqual(starts(seen), ["a", "b", "c"]);
        assert.ok(seen.includes("c:end"));
    });

    it("keeps going after a stage throws, and says which one", async () => {
        const seen: Seen = [];
        const failures: [string, unknown][] = [];
        const boom = new Error("boom");
        const run = createPipeline(
            [stage("a", 10, boom), stage("b", 10), stage("c", 20)],
            (name, error) => void failures.push([name, error]),
        );

        await run(seen);

        assert.deepEqual(starts(seen), ["a", "b", "c"]);
        assert.deepEqual(failures, [["a", boom]]);
    });

    it("does nothing with no stages", async () => {
        await createPipeline([], () => {})();
    });
});

describe("humansOnly", () => {
    const handled: string[] = [];
    const handler = humansOnly(
        async (message: { id: string; author: { bot: boolean }; webhookId: string | null }) => {
            handled.push(message.id);

            return true;
        },
    );

    it("passes people through and returns what the handler says", async () => {
        assert.equal(await handler({ id: "m1", author: { bot: false }, webhookId: null }), true);
        assert.deepEqual(handled, ["m1"]);
    });

    it("skips bots and webhooks without calling the handler", async () => {
        assert.equal(await handler({ id: "m2", author: { bot: true }, webhookId: null }), false);
        assert.equal(await handler({ id: "m3", author: { bot: false }, webhookId: "w1" }), false);
        assert.deepEqual(handled, ["m1"]);
    });
});
