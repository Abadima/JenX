import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { DegeneralStore } from "../../../src/features/degeneral/store.js";

let directory: string;
let counter = 0;

const nextFile = () => join(directory, `store-${counter++}.json`);

before(async () => {
    directory = await mkdtemp(join(tmpdir(), "jenx-degeneral-"));
});

after(async () => {
    await rm(directory, { recursive: true, force: true });
});

describe("DegeneralStore", () => {
    it("gives an unconfigured guild the defaults: on, no role, nothing ignored", () => {
        const settings = new DegeneralStore(nextFile()).get("g1");

        assert.equal(settings.roleId, undefined);
        assert.equal(settings.enabled, true);
        assert.deepEqual(settings.ignored, []);
    });

    it("changes one setting without touching the others", async () => {
        const store = new DegeneralStore(nextFile());

        await store.update("g1", { roleId: "r1" });
        await store.update("g1", { ignored: ["c1", "c2"] });
        await store.update("g1", { enabled: false });

        assert.deepEqual(store.get("g1"), {
            roleId: "r1",
            enabled: false,
            ignored: ["c1", "c2"],
            ignoredRoles: [],
        });
    });

    it("resolves to the settings as they are now", async () => {
        const store = new DegeneralStore(nextFile());

        assert.deepEqual(await store.update("g1", { roleId: "r1", enabled: false }), {
            roleId: "r1",
            enabled: false,
            ignored: [],
            ignoredRoles: [],
        });
    });

    it("clears the role with null", async () => {
        const store = new DegeneralStore(nextFile());

        await store.update("g1", { roleId: "r1" });
        await store.update("g1", { roleId: null });

        assert.equal(store.get("g1").roleId, undefined);
    });

    it("ignores repeated channel ids", async () => {
        const store = new DegeneralStore(nextFile());

        await store.update("g1", { ignored: ["c1", "c1", "c2"] });

        assert.deepEqual(store.get("g1").ignored, ["c1", "c2"]);
    });

    it("keeps guilds apart", async () => {
        const store = new DegeneralStore(nextFile());

        await store.update("g1", { roleId: "r1" });
        await store.update("g2", { roleId: "r2", enabled: false });

        assert.equal(store.get("g1").roleId, "r1");
        assert.equal(store.get("g1").enabled, true);
        assert.equal(store.get("g2").roleId, "r2");
        assert.equal(store.get("g2").enabled, false);
    });

    it("writes only what differs from the defaults, and nothing for a guild with nothing set", async () => {
        const file = nextFile();
        const store = new DegeneralStore(file);

        await store.update("g1", { roleId: "r1" });
        assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { g1: { roleId: "r1" } });

        await store.update("g1", { enabled: false, ignored: ["c1"] });
        assert.deepEqual(JSON.parse(await readFile(file, "utf8")), {
            g1: { roleId: "r1", enabled: false, ignored: ["c1"] },
        });

        await store.update("g1", { roleId: null, enabled: true, ignored: [] });
        assert.deepEqual(JSON.parse(await readFile(file, "utf8")), {});
    });

    it("persists across instances", async () => {
        const file = nextFile();

        await new DegeneralStore(file).update("g1", {
            roleId: "r1",
            enabled: false,
            ignored: ["c1"],
        });

        assert.deepEqual(new DegeneralStore(file).get("g1"), {
            roleId: "r1",
            enabled: false,
            ignored: ["c1"],
            ignoredRoles: [],
        });
    });

    it("reads the first version of the file, which held just the role id", async () => {
        const file = nextFile();

        await writeFile(file, JSON.stringify({ g1: "r1" }));

        assert.deepEqual(new DegeneralStore(file).get("g1"), {
            roleId: "r1",
            enabled: true,
            ignored: [],
            ignoredRoles: [],
        });
    });

    it("applies overlapping changes in order", async () => {
        const file = nextFile();
        const store = new DegeneralStore(file);

        await Promise.all([
            store.update("g1", { ignored: ["c1"] }),
            store.update("g1", { roleId: "r1" }),
            store.update("g1", { ignored: ["c1", "c2"] }),
        ]);

        assert.deepEqual(new DegeneralStore(file).get("g1"), {
            roleId: "r1",
            enabled: true,
            ignored: ["c1", "c2"],
            ignoredRoles: [],
        });
    });

    it("refuses to start on a malformed file instead of overwriting it", async () => {
        for (const content of [
            "not json",
            JSON.stringify([]),
            JSON.stringify({ g1: 5 }),
            JSON.stringify({ g1: { roleId: 5 } }),
            JSON.stringify({ g1: { enabled: "yes" } }),
            JSON.stringify({ g1: { ignored: [1] } }),
        ]) {
            const file = nextFile();

            await writeFile(file, content);
            assert.throws(() => new DegeneralStore(file), undefined, content);
            assert.equal(await readFile(file, "utf8"), content);
        }
    });

    it("leaves state untouched when a write fails", async () => {
        const store = new DegeneralStore(join(directory, "blocked", "x.json"));

        // A file where the directory should be makes every write fail.
        await writeFile(join(directory, "blocked"), "");

        await assert.rejects(store.update("g1", { roleId: "r1" }));
        assert.equal(store.get("g1").roleId, undefined);
    });
});

describe("DegeneralStore ignored roles", () => {
    it("starts empty", () => {
        assert.deepEqual(new DegeneralStore(nextFile()).get("g1").ignoredRoles, []);
    });

    it("changes without touching the other settings", async () => {
        const store = new DegeneralStore(nextFile());

        await store.update("g1", { roleId: "r1", ignored: ["c1"] });
        await store.update("g1", { ignoredRoles: ["bad1", "bad2"] });

        assert.deepEqual(store.get("g1"), {
            roleId: "r1",
            enabled: true,
            ignored: ["c1"],
            ignoredRoles: ["bad1", "bad2"],
        });

        await store.update("g1", { enabled: false });

        assert.deepEqual(store.get("g1").ignoredRoles, ["bad1", "bad2"]);
    });

    it("ignores repeated ids and clears with an empty list", async () => {
        const store = new DegeneralStore(nextFile());

        await store.update("g1", { ignoredRoles: ["a", "a", "b"] });
        assert.deepEqual(store.get("g1").ignoredRoles, ["a", "b"]);

        await store.update("g1", { ignoredRoles: [] });
        assert.deepEqual(store.get("g1").ignoredRoles, []);
    });

    it("keeps guilds apart", async () => {
        const store = new DegeneralStore(nextFile());

        await store.update("g1", { ignoredRoles: ["a"] });

        assert.deepEqual(store.get("g2").ignoredRoles, []);
    });

    it("writes them only when there are some, and keeps a guild that has nothing else", async () => {
        const file = nextFile();
        const store = new DegeneralStore(file);

        await store.update("g1", { ignoredRoles: ["a"] });
        assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { g1: { ignoredRoles: ["a"] } });

        await store.update("g1", { ignoredRoles: [] });
        assert.deepEqual(JSON.parse(await readFile(file, "utf8")), {});
    });

    it("persists across instances", async () => {
        const file = nextFile();

        await new DegeneralStore(file).update("g1", { ignoredRoles: ["a", "b"] });

        assert.deepEqual(new DegeneralStore(file).get("g1").ignoredRoles, ["a", "b"]);
    });

    it("refuses to start on a malformed list instead of overwriting it", async () => {
        for (const content of [
            JSON.stringify({ g1: { ignoredRoles: "a" } }),
            JSON.stringify({ g1: { ignoredRoles: [1] } }),
            JSON.stringify({ g1: { ignoredRoles: {} } }),
        ]) {
            const file = nextFile();

            await writeFile(file, content);
            assert.throws(() => new DegeneralStore(file), undefined, content);
            assert.equal(await readFile(file, "utf8"), content);
        }
    });
});
