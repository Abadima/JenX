import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { AutoDeleteStore } from "../../../src/features/auto-delete/store.js";

let directory: string;
let counter = 0;

const nextFile = () => join(directory, `store-${counter++}.json`);

before(async () => {
    directory = await mkdtemp(join(tmpdir(), "jenx-store-"));
});

after(async () => {
    await rm(directory, { recursive: true, force: true });
});

describe("AutoDeleteStore", () => {
    it("starts empty when the file does not exist", () => {
        const store = new AutoDeleteStore(nextFile());

        assert.deepEqual(store.list("g1"), []);
        assert.equal(store.has("g1", "c1"), false);
    });

    it("makes the given channels exactly the guild's channels", async () => {
        const store = new AutoDeleteStore(nextFile());

        await store.set("g1", ["c1", "c2"]);
        assert.equal(store.has("g1", "c1"), true);
        assert.deepEqual(store.list("g1"), ["c1", "c2"]);

        await store.set("g1", ["c2", "c3"]);
        assert.equal(store.has("g1", "c1"), false);
        assert.deepEqual(store.list("g1"), ["c2", "c3"]);

        await store.set("g1", []);
        assert.deepEqual(store.list("g1"), []);
    });

    it("ignores repeated ids", async () => {
        const store = new AutoDeleteStore(nextFile());

        await store.set("g1", ["c1", "c1", "c2"]);

        assert.deepEqual(store.list("g1"), ["c1", "c2"]);
    });

    it("keeps guilds apart", async () => {
        const store = new AutoDeleteStore(nextFile());

        await store.set("g1", ["c1", "c2"]);
        await store.set("g2", ["c3"]);

        assert.deepEqual(store.list("g1"), ["c1", "c2"]);
        assert.deepEqual(store.list("g2"), ["c3"]);
        assert.equal(store.has("g2", "c1"), false);
    });

    it("persists across instances", async () => {
        const file = nextFile();

        await new AutoDeleteStore(file).set("g1", ["c1", "c2"]);
        await new AutoDeleteStore(file).set("g1", ["c2"]);

        assert.deepEqual(new AutoDeleteStore(file).list("g1"), ["c2"]);
    });

    it("drops a guild once it has no channels", async () => {
        const file = nextFile();
        const store = new AutoDeleteStore(file);

        await store.set("g1", ["c1"]);
        await store.set("g1", []);

        assert.deepEqual(JSON.parse(await readFile(file, "utf8")), {});
    });

    it("applies overlapping changes in order, the last one winning", async () => {
        const file = nextFile();
        const store = new AutoDeleteStore(file);

        await Promise.all(
            [["c1"], ["c1", "c2"], ["c3"], ["c3", "c4"]].map((ids) => store.set("g1", ids)),
        );

        assert.deepEqual(new AutoDeleteStore(file).list("g1"), ["c3", "c4"]);
    });

    it("leaves memory unchanged when the write fails", async () => {
        const parent = nextFile();
        const store = new AutoDeleteStore(join(parent, "data.json"));

        // The parent "directory" becomes a regular file, so the write cannot succeed.
        await writeFile(parent, "not a directory");

        await assert.rejects(store.set("g1", ["c1"]));
        assert.equal(store.has("g1", "c1"), false);
    });

    it("refuses to start on malformed data instead of overwriting it", async () => {
        const broken = nextFile();
        const wrongShape = nextFile();

        await writeFile(broken, "{ nope");
        await writeFile(wrongShape, JSON.stringify({ g1: [1, 2] }));

        assert.throws(() => new AutoDeleteStore(broken));
        assert.throws(() => new AutoDeleteStore(wrongShape), /Invalid/);
    });
});
