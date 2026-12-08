import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MessageFlags, PermissionFlagsBits } from "discord.js";

import { data, execute } from "../../../../src/commands/fun/uwu/chatInput.js";
import { UwuLocks } from "../../../../src/features/uwu/locks.js";

const role = (position: number) => ({
    position,
    comparePositionTo(other: { position: number }) {
        return this.position - other.position;
    },
});
const person = (id: string, name: string, position: number) => ({
    id,
    displayName: name,
    displayAvatarURL: () => `https://cdn/${id}.png`,
    roles: { highest: role(position) },
});

interface Setup {
    subcommand?: string;
    target?: { id: string; bot?: boolean; displayName?: string } | null;
    targetMember?: ReturnType<typeof person> | null;
    minutes?: number | null;
    missing?: string[];
    inGuild?: boolean;
    ownerId?: string;
    invokerPosition?: number;
    optedOut?: string[];
}

function setup({
    subcommand = "start",
    target = null,
    targetMember = null,
    minutes = null,
    missing = [],
    inGuild = true,
    ownerId = "owner",
    invokerPosition = 10,
    optedOut = [],
}: Setup = {}) {
    const replies: any[] = [];
    const locks = new UwuLocks();
    const invoker = person("mod", "Mod", invokerPosition);

    return {
        replies,
        locks,
        run: () =>
            execute(
                {
                    inGuild: () => inGuild,
                    guildId: "g1",
                    guild: { ownerId },
                    user: {
                        id: "mod",
                        displayName: "Mod Global",
                        displayAvatarURL: () => "https://cdn/global.png",
                    },
                    member: invoker,
                    appPermissions: { missing: () => missing },
                    options: {
                        getSubcommand: () => subcommand,
                        getUser: () => target,
                        getMember: () => targetMember,
                        getInteger: () => minutes,
                    },
                    reply: async (options: unknown) => void replies.push(options),
                } as never,
                locks,
                { isOut: (_feature: string, id: string) => optedOut.includes(id) },
            ),
    };
}

const ana = person("ana", "Ana", 1);
const targetAna = { id: "ana", displayName: "Ana" };
const isPrivate = (reply: any) => reply.flags === MessageFlags.Ephemeral;

describe("/uwu", () => {
    it("is for moderators by default, in servers only", () => {
        const json: any = data.toJSON();

        assert.equal(json.default_member_permissions, String(PermissionFlagsBits.ModerateMembers));
        assert.deepEqual(json.contexts, [0]);
    });

    it("has start (a user and minutes) and stop (a user)", () => {
        const json: any = data.toJSON();
        const shape = (option: any) => [
            option.name,
            option.type,
            option.min_value,
            option.max_value,
            option.required ?? false,
        ];

        assert.deepEqual(
            json.options.map((option: any) => [option.name, (option.options ?? []).map(shape)]),
            [
                [
                    "start",
                    [
                        ["user", 6, undefined, undefined, false],
                        ["minutes", 4, 1, 60, false],
                    ],
                ],
                ["stop", [["user", 6, undefined, undefined, false]]],
            ],
        );
    });

    it("keeps every description within Discord's 100 characters", () => {
        const json: any = data.toJSON();

        for (const option of [
            json,
            ...json.options,
            ...json.options.flatMap((o: any) => o.options),
        ]) {
            assert.ok(option.description.length <= 100, option.name);
        }
    });

    describe("on yourself", () => {
        it("starts for ten minutes by default, as the name and avatar you have here", async () => {
            const { run, replies, locks } = setup();

            await run();

            const lock = locks.get("g1", "mod");

            assert.equal(lock?.name, "Mod");
            assert.equal(lock?.avatarUrl, "https://cdn/mod.png");
            assert.ok(
                lock &&
                    lock.expiresAt - Date.now() > 9 * 60_000 &&
                    lock.expiresAt - Date.now() <= 10 * 60_000,
            );
            assert.equal(replies[0].content, "UwU'ing for 10 minutes.");
            assert.ok(isPrivate(replies[0]));
        });

        it("takes the number of minutes, and says 1 minute not 1 minutes", async () => {
            const three = setup({ minutes: 3 });
            const one = setup({ minutes: 1 });

            await three.run();
            await one.run();

            assert.equal(three.replies[0].content, "UwU'ing for 3 minutes.");
            assert.equal(one.replies[0].content, "UwU'ing for 1 minute.");
        });

        it("treats naming yourself like naming nobody", async () => {
            const { run, replies, locks } = setup({ target: { id: "mod" } });

            await run();

            assert.ok(locks.get("g1", "mod"));
            assert.ok(isPrivate(replies[0]));
        });
    });

    describe("on someone else", () => {
        it("locks them as the name and avatar they have here, and tells only you", async () => {
            const { run, replies, locks } = setup({
                target: targetAna,
                targetMember: ana,
                minutes: 5,
            });

            await run();

            assert.equal(locks.get("g1", "ana")?.name, "Ana");
            assert.equal(locks.get("g1", "ana")?.avatarUrl, "https://cdn/ana.png");
            assert.equal(locks.get("g1", "mod"), undefined);
            assert.equal(replies[0].content, "UwU'ing Ana for 5 minutes.");
            assert.ok(isPrivate(replies[0]));
            assert.equal(replies.length, 1);
        });

        it("will not lock someone who opted out", async () => {
            const { run, replies, locks } = setup({
                target: targetAna,
                targetMember: ana,
                optedOut: ["ana"],
            });

            await run();

            assert.equal(locks.size, 0);
            assert.ok(isPrivate(replies[0]));
            assert.match(replies[0].content, /opted out/);
        });

        for (const [why, options] of [
            ["a bot", { target: { id: "bot", bot: true }, targetMember: person("bot", "Bot", 1) }],
            ["someone who left", { target: targetAna, targetMember: null }],
            [
                "the server owner",
                { target: { id: "owner" }, targetMember: person("owner", "Owner", 1) },
            ],
            [
                "someone with the same top role",
                { target: targetAna, targetMember: person("ana", "Ana", 10) },
            ],
            [
                "someone with a higher top role",
                { target: targetAna, targetMember: person("ana", "Ana", 11) },
            ],
        ] as const) {
            it(`will not lock ${why}`, async () => {
                const { run, replies, locks } = setup(options);

                await run();

                assert.equal(locks.size, 0);
                assert.ok(isPrivate(replies[0]));
            });
        }

        it("lets the server owner lock anyone, whatever their roles", async () => {
            const { run, locks } = setup({
                ownerId: "mod",
                invokerPosition: 0,
                target: targetAna,
                targetMember: person("ana", "Ana", 50),
            });

            await run();

            assert.ok(locks.get("g1", "ana"));
        });
    });

    it("refuses, and locks nobody, when the bot lacks permissions here", async () => {
        const { run, replies, locks } = setup({
            target: targetAna,
            targetMember: ana,
            missing: ["ManageWebhooks", "ManageMessages"],
        });

        await run();

        assert.equal(locks.size, 0);
        assert.ok(isPrivate(replies[0]));
        assert.match(replies[0].content, /Manage Webhooks/);
        assert.match(replies[0].content, /Manage Messages/);
    });

    it("only works in a server", async () => {
        const { run, replies, locks } = setup({ inGuild: false });

        await run();

        assert.equal(locks.size, 0);
        assert.ok(isPrivate(replies[0]));
    });

    describe("stop", () => {
        it("ends your own", async () => {
            const { run, replies, locks } = setup({ subcommand: "stop" });

            locks.start("g1", "mod", { name: "Mod", avatarUrl: "x" }, 60_000);
            await run();

            assert.equal(locks.get("g1", "mod"), undefined);
            assert.equal(replies[0].content, "Stopped UwU'ing.");
        });

        it("ends someone else's", async () => {
            const { run, replies, locks } = setup({ subcommand: "stop", target: targetAna });

            locks.start("g1", "ana", { name: "Ana", avatarUrl: "x" }, 60_000);
            await run();

            assert.equal(locks.get("g1", "ana"), undefined);
            assert.equal(replies[0].content, "Stopped Ana's UwU'ing.");
        });

        it("says when there was nothing to stop", async () => {
            const own = setup({ subcommand: "stop" });
            const other = setup({ subcommand: "stop", target: targetAna });

            await own.run();
            await other.run();

            assert.equal(own.replies[0].content, "You're not UwU'ing.");
            assert.equal(other.replies[0].content, "Ana isn't UwU'ing.");
        });
    });
});
