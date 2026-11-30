import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { leanCache } from "../../src/kernel/cache.js";

const BOT_ID = "900000000000000001";

/** What discord.js does for each manager: asks the factory for its backing collection. */
function cacheFor(name: string, botId: string | undefined = BOT_ID) {
    const make = leanCache(() => botId) as unknown as (
        managerType: { name: string },
        holds: undefined,
        manager: object,
    ) => Map<string, { id: string }>;

    return make({ name }, undefined, {});
}

function fill(cache: Map<string, { id: string }>, count: number): void {
    for (let index = 0; index < count; index++) {
        const id = String(index);

        cache.set(id, { id });
    }
}

describe("leanCache", () => {
    it("keeps no messages", () => {
        const cache = cacheFor("MessageManager");

        fill(cache, 1_000);

        assert.equal(cache.size, 0);
    });

    for (const name of ["UserManager", "GuildMemberManager"]) {
        it(`${name} keeps only the bot, however many people appear`, () => {
            const cache = cacheFor(name);

            fill(cache, 1_000);
            cache.set(BOT_ID, { id: BOT_ID });
            fill(cache, 1_000);

            assert.deepEqual([...cache.keys()], [BOT_ID]);
        });

        it(`${name} keeps nothing until the bot's id is known`, () => {
            const cache = cacheFor(name, undefined);

            fill(cache, 10);

            assert.equal(cache.size, 0);
        });
    }

    it("leaves every other cache alone", () => {
        // Channels, roles and guilds back permission checks and the settings command.
        for (const name of ["ThreadManager", "GuildBanManager", "Anything"]) {
            const cache = cacheFor(name);

            fill(cache, 1_000);

            assert.equal(cache.size, 1_000, name);
        }
    });
});
