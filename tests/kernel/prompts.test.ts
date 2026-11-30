import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PendingPrompts, type Schedule } from "../../src/kernel/prompts.js";

const tick = () => new Promise((resolve) => setImmediate(resolve));

/** A clock the test drives: nothing fires until `fire` says so. */
function clock() {
    const tasks: { run: () => void; ms: number; cancelled: boolean }[] = [];
    const schedule: Schedule = (run, ms) => {
        const task = { run, ms, cancelled: false };

        tasks.push(task);

        return () => {
            task.cancelled = true;
        };
    };

    return {
        schedule,
        tasks,
        /** What happens when the timer goes off; a cancelled timer does nothing. */
        fire: (index = 0) => {
            if (!tasks[index]!.cancelled) tasks[index]!.run();
        },
    };
}

/** A message that records its own deletion. */
function prompt(id: string, delete_: () => Promise<unknown> = async () => undefined) {
    const deleted: string[] = [];

    return {
        deleted,
        message: {
            id,
            delete: async () => {
                await delete_();
                deleted.push(id);
            },
        },
    };
}

describe("PendingPrompts", () => {
    it("deletes a prompt when its time is up", async () => {
        const { schedule, fire } = clock();
        const pending = new PendingPrompts(schedule);
        const a = prompt("a");

        pending.keep(a.message, 1_000);
        assert.deepEqual(a.deleted, []);

        fire();
        await tick();

        assert.deepEqual(a.deleted, ["a"]);
    });

    it("gives each prompt the lifetime its feature asked for", () => {
        const { schedule, tasks } = clock();
        const pending = new PendingPrompts(schedule);

        pending.keep(prompt("a").message, 1_000);
        pending.keep(prompt("b").message, 300_000);

        assert.deepEqual(
            tasks.map((task) => task.ms),
            [1_000, 300_000],
        );
    });

    it("does not delete a prompt that was released (it is being handled elsewhere)", async () => {
        const { schedule, tasks, fire } = clock();
        const pending = new PendingPrompts(schedule);
        const a = prompt("a");

        pending.keep(a.message, 1_000);
        pending.release("a");
        fire();
        await tick();

        assert.equal(tasks[0]!.cancelled, true);
        assert.deepEqual(a.deleted, []);
        assert.equal(pending.size, 0);
    });

    it("forgets a prompt after deleting it, so it is never deleted twice", async () => {
        const { schedule, fire } = clock();
        const pending = new PendingPrompts(schedule);
        const a = prompt("a");

        pending.keep(a.message, 1_000);
        fire();
        await tick();
        await pending.clear();

        assert.deepEqual(a.deleted, ["a"]);
        assert.equal(pending.size, 0);
    });

    it("keeping the same message again replaces its timer instead of adding a second one", async () => {
        const { schedule, tasks, fire } = clock();
        const pending = new PendingPrompts(schedule);
        const a = prompt("a");

        pending.keep(a.message, 1_000);
        pending.keep(a.message, 2_000);

        assert.equal(pending.size, 1);
        assert.equal(tasks[0]!.cancelled, true, "the first timer is cancelled, not leaked");

        fire(0);
        fire(1);
        await tick();

        assert.deepEqual(a.deleted, ["a"]);
    });

    it("clear deletes every waiting prompt at once, whichever feature kept it, and stops their timers", async () => {
        const { schedule, tasks, fire } = clock();
        const pending = new PendingPrompts(schedule);
        const [a, b, c] = [prompt("a"), prompt("b"), prompt("c")];

        pending.keep(a.message, 1_000);
        pending.keep(b.message, 60_000);
        pending.keep(c.message, 300_000);

        await pending.clear();

        assert.deepEqual([a.deleted, b.deleted, c.deleted], [["a"], ["b"], ["c"]]);
        assert.ok(tasks.every((task) => task.cancelled));
        assert.equal(pending.size, 0);

        for (let i = 0; i < 3; i++) fire(i);
        await tick();

        assert.deepEqual([a.deleted, b.deleted, c.deleted], [["a"], ["b"], ["c"]]);
    });

    it("clear with nothing waiting does nothing", async () => {
        await new PendingPrompts(clock().schedule).clear();
    });

    it("holds at most its cap: past it, the oldest is deleted at once", async () => {
        const { schedule, tasks } = clock();
        const pending = new PendingPrompts(schedule, 2);
        const [a, b, c] = [prompt("a"), prompt("b"), prompt("c")];

        pending.keep(a.message, 1_000);
        pending.keep(b.message, 1_000);
        pending.keep(c.message, 1_000);
        await tick();

        assert.equal(pending.size, 2);
        assert.deepEqual(a.deleted, ["a"]);
        assert.deepEqual([b.deleted, c.deleted], [[], []]);
        assert.equal(tasks[0]!.cancelled, true);
    });

    it("holds at most 100 prompts by default", async () => {
        const pending = new PendingPrompts(clock().schedule);
        const prompts = Array.from({ length: 150 }, (_, i) => prompt(`p${i}`));

        for (const p of prompts) pending.keep(p.message, 1_000);
        await tick();

        assert.equal(pending.size, 100);
        assert.equal(prompts.filter((p) => p.deleted.length > 0).length, 50, "the 50 oldest went");
        assert.deepEqual(prompts[0]!.deleted, ["p0"]);
        assert.deepEqual(prompts[149]!.deleted, []);
    });

    it("one prompt that cannot be deleted does not stop the others", async () => {
        const pending = new PendingPrompts(clock().schedule);
        const gone = prompt("gone", async () => {
            throw Object.assign(new Error("Unknown Message"), { code: 10008 });
        });
        const broken = prompt("broken", async () => {
            throw new Error("Missing Permissions");
        });
        const fine = prompt("fine");

        for (const p of [gone, broken, fine]) pending.keep(p.message, 1_000);

        await pending.clear();

        assert.deepEqual(fine.deleted, ["fine"]);
    });

    it("a failing delete on timeout does not throw out of the timer", async () => {
        const { schedule, fire } = clock();
        const pending = new PendingPrompts(schedule);

        pending.keep(
            prompt("a", async () => {
                throw new Error("boom");
            }).message,
            1_000,
        );

        fire();
        await tick();
    });

    it("clear gives up after the cap when Discord does not answer, so shutdown can go on", async () => {
        const pending = new PendingPrompts(clock().schedule);

        pending.keep(prompt("stuck", () => new Promise(() => undefined)).message, 1_000);

        const started = performance.now();

        await pending.clear(30);

        assert.ok(performance.now() - started < 1_000);
    });

    it("works on the real clock", async () => {
        const pending = new PendingPrompts();
        const a = prompt("a");

        pending.keep(a.message, 15);
        await new Promise((resolve) => setTimeout(resolve, 80));

        assert.deepEqual(a.deleted, ["a"]);
    });
});
