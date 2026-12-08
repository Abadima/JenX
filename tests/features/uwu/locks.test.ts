import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { UwuLocks } from "../../../src/features/uwu/locks.js";

const profile = { name: "Ana", avatarUrl: "https://cdn/a.png" };

describe("UwuLocks", () => {
    it("locks someone until the time is up", () => {
        const locks = new UwuLocks();

        locks.start("g1", "u1", profile, 60_000, 1_000);

        assert.deepEqual(locks.get("g1", "u1", 1_000), { ...profile, expiresAt: 61_000 });
        assert.ok(locks.get("g1", "u1", 60_999));
        assert.equal(locks.get("g1", "u1", 61_000), undefined);
    });

    it("keeps locks per server", () => {
        const locks = new UwuLocks();

        locks.start("g1", "u1", profile, 60_000, 0);

        assert.equal(locks.get("g2", "u1", 1), undefined);
        assert.equal(locks.get("g1", "u2", 1), undefined);
    });

    it("stops a lock and says whether there was one", () => {
        const locks = new UwuLocks();

        locks.start("g1", "u1", profile, 60_000, 0);

        assert.equal(locks.stop("g1", "u1", 1), true);
        assert.equal(locks.get("g1", "u1", 1), undefined);
        assert.equal(locks.stop("g1", "u1", 1), false);
    });

    it("does not count an expired lock as one to stop", () => {
        const locks = new UwuLocks();

        locks.start("g1", "u1", profile, 1_000, 0);

        assert.equal(locks.stop("g1", "u1", 5_000), false);
    });

    it("starting again restarts the clock", () => {
        const locks = new UwuLocks();

        locks.start("g1", "u1", profile, 1_000, 0);
        locks.start("g1", "u1", profile, 60_000, 500);

        assert.equal(locks.get("g1", "u1", 2_000)?.expiresAt, 60_500);
        assert.equal(locks.size, 1);
    });

    it("ends someone's locks in every server", () => {
        const locks = new UwuLocks();

        locks.start("g1", "u1", profile, 60_000, 0);
        locks.start("g2", "u1", profile, 60_000, 0);
        locks.start("g1", "u2", profile, 60_000, 0);

        assert.equal(locks.stopAll("u1"), 2);
        assert.equal(locks.get("g1", "u1", 1), undefined);
        assert.equal(locks.get("g2", "u1", 1), undefined);
        assert.ok(locks.get("g1", "u2", 1));
        assert.equal(locks.stopAll("u1"), 0);
    });

    it("never holds more than its limit, dropping expired locks first, then the oldest", () => {
        const locks = new UwuLocks(3);

        locks.start("g", "old", profile, 1_000, 0);
        locks.start("g", "b", profile, 60_000, 1);
        locks.start("g", "c", profile, 60_000, 2);
        locks.start("g", "d", profile, 60_000, 5_000); // "old" expired: it goes

        assert.equal(locks.size, 3);
        assert.equal(locks.get("g", "old", 5_000), undefined);

        locks.start("g", "e", profile, 60_000, 5_001); // nothing expired: the oldest goes

        assert.equal(locks.size, 3);
        assert.equal(locks.get("g", "b", 5_001), undefined);
        assert.ok(locks.get("g", "e", 5_001));
    });
});
