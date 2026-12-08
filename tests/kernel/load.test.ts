import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { loadEventDirectory } from "../../src/kernel/load.js";

let root: string;
let counter = 0;

before(async () => {
    root = await mkdtemp(join(tmpdir(), "jenx-load-"));
    // Without this, Node would read the files below as CommonJS.
    await writeFile(join(root, "package.json"), '{ "type": "module" }');
});

after(async () => {
    await rm(root, { recursive: true, force: true });
});

/** Writes `{ "event/file.js": source }` into a fresh events directory. */
async function eventsDir(files: Record<string, string>): Promise<string> {
    const directory = join(root, `events-${counter++}`);

    for (const [path, source] of Object.entries(files)) {
        await mkdir(join(directory, path, ".."), { recursive: true });
        await writeFile(join(directory, path), source);
    }

    return directory;
}

const stage = (priority: number, name: string, result: boolean) =>
    `export const priority = ${priority};\nexport const handle = async (seen) => { seen.push("${name}"); return ${result}; };\n`;

describe("loadEventDirectory", () => {
    it("turns the stages in an event folder into one listener, run by priority", async () => {
        const directory = await eventsDir({
            "messageCreate/second.js": stage(20, "second", true),
            "messageCreate/first.js": stage(10, "first", false),
            "messageCreate/third.js": stage(30, "third", false),
        });

        const events = await loadEventDirectory(directory);
        const seen: string[] = [];

        assert.equal(events.length, 1);
        assert.equal(events[0]!.name, "messageCreate");

        await events[0]!.execute(seen as never);

        assert.deepEqual(seen, ["first", "second"]);
    });

    it("still registers a file with execute as its own listener", async () => {
        const directory = await eventsDir({
            "ready/index.js": "export const once = true;\nexport const execute = () => {};\n",
            "messageCreate/only.js": stage(10, "only", false),
        });

        const events = await loadEventDirectory(directory);

        assert.deepEqual(events.map((event) => [event.name, event.once ?? false]).sort(), [
            ["messageCreate", false],
            ["ready", true],
        ]);
    });

    it("ignores helper modules that opt out", async () => {
        const directory = await eventsDir({
            "messageCreate/helper.js": "export const event = false;\n",
        });

        assert.deepEqual(await loadEventDirectory(directory), []);
    });

    it("keeps each event folder's stages apart", async () => {
        const directory = await eventsDir({
            "messageCreate/a.js": stage(10, "message", false),
            "messageUpdate/a.js": stage(10, "update", false),
        });

        const events = await loadEventDirectory(directory);

        assert.deepEqual(events.map((event) => event.name).sort(), [
            "messageCreate",
            "messageUpdate",
        ]);
    });

    it("refuses a stage without a priority", async () => {
        const directory = await eventsDir({
            "messageCreate/bad.js": "export const handle = async () => false;\n",
        });

        await assert.rejects(loadEventDirectory(directory), /Failed to load event/);
    });

    it("lets stages share a priority, and they run together", async () => {
        const directory = await eventsDir({
            "messageCreate/a.js": stage(10, "a", false),
            "messageCreate/b.js": stage(10, "b", false),
        });

        const events = await loadEventDirectory(directory);
        const seen: string[] = [];

        await events[0]!.execute(seen as never);

        assert.deepEqual(seen.sort(), ["a", "b"]);
    });

    it("refuses a file that is neither a listener nor a stage", async () => {
        const directory = await eventsDir({
            "messageCreate/odd.js": "export const nothing = 1;\n",
        });

        await assert.rejects(loadEventDirectory(directory), /Failed to load event/);
    });
});
