import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { OptStore } from "../../../src/features/opt/store.js";

let directory: string;
let counter = 0;

const nextFile = () => join(directory, `opt-${counter++}.json`);

before(async () => {
    directory = await mkdtemp(join(tmpdir(), "jenx-opt-"));
});

after(async () => {
    await rm(directory, { recursive: true, force: true });
});

describe("OptStore", () => {
    it("starts with nobody opted out when the file does not exist", () => {
        assert.equal(new OptStore(nextFile()).isOut("uwu", "u1"), false);
    });

    it("opts someone out and back in", async () => {
        const store = new OptStore(nextFile());

        await store.setOut("uwu", "u1", true);
        assert.equal(store.isOut("uwu", "u1"), true);

        await store.setOut("uwu", "u1", false);
        assert.equal(store.isOut("uwu", "u1"), false);
    });

    it("keeps each feature and person separate", async () => {
        const store = new OptStore(nextFile());

        await store.setOut("uwu", "u1", true);

        assert.equal(store.isOut("uwu", "u2"), false);
        assert.equal(store.isOut("other", "u1"), false);
    });

    it("is remembered after a restart, and holds only ids", async () => {
        const file = nextFile();

        await new OptStore(file).setOut("uwu", "u1", true);

        assert.equal(new OptStore(file).isOut("uwu", "u1"), true);
        assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { uwu: ["u1"] });
    });

    it("drops a feature with nobody left in it from the file", async () => {
        const file = nextFile();
        const store = new OptStore(file);

        await store.setOut("uwu", "u1", true);
        await store.setOut("uwu", "u1", false);

        assert.deepEqual(JSON.parse(await readFile(file, "utf8")), {});
    });

    it("handles many opt-outs at once", async () => {
        const store = new OptStore(nextFile());
        const ids = Array.from({ length: 25 }, (_, index) => `u${index}`);

        await Promise.all(ids.map((id) => store.setOut("uwu", id, true)));

        for (const id of ids) assert.equal(store.isOut("uwu", id), true, id);
    });

    it("refuses a malformed file and leaves it alone", async () => {
        for (const content of ["not json", "[]", '{"uwu": "u1"}', '{"uwu": [1]}']) {
            const file = nextFile();

            await writeFile(file, content);
            assert.throws(() => new OptStore(file), Error, content);
            assert.equal(await readFile(file, "utf8"), content);
        }
    });
});
