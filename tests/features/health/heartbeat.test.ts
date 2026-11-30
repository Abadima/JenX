import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { writeHeartbeat } from "../../../src/features/health/heartbeat.js";

describe("writeHeartbeat", () => {
    it("writes the current time while the client is ready", async () => {
        const directory = await mkdtemp(join(tmpdir(), "jenx-health-"));
        const file = join(directory, "healthy");

        try {
            const before = Date.now();

            assert.equal(await writeHeartbeat({ isReady: () => true }, file), true);

            const written = Number(await readFile(file, "utf8"));

            assert.ok(written >= before && written <= Date.now());
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    });

    it("writes nothing while the client is not ready", async () => {
        const directory = await mkdtemp(join(tmpdir(), "jenx-health-"));
        const file = join(directory, "healthy");

        try {
            assert.equal(await writeHeartbeat({ isReady: () => false }, file), false);
            await assert.rejects(stat(file), { code: "ENOENT" });
        } finally {
            await rm(directory, { recursive: true, force: true });
        }
    });
});
