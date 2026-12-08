import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MessageFlags } from "discord.js";

import { data, execute } from "../../../../src/commands/utilities/opt/chatInput.js";
import { OPT_FEATURES } from "../../../../src/features/opt/features.js";

function setup(subcommand: string, feature: string | null = "uwu") {
    const replies: any[] = [];
    const calls: string[] = [];
    const ended: string[] = [];
    const features = { uwu: { label: "UwU", onOut: (userId: string) => void ended.push(userId) } };

    return {
        replies,
        calls,
        ended,
        run: () =>
            execute(
                {
                    user: { id: "u1" },
                    options: { getSubcommand: () => subcommand, getString: () => feature },
                    reply: async (options: unknown) => void replies.push(options),
                } as never,
                {
                    setOut: async (name: string, userId: string, out: boolean) => {
                        calls.push(`${name}:${userId}:${out}`);
                    },
                },
                features,
            ),
    };
}

describe("/opt", () => {
    it("has in and out, each taking a feature from a list", () => {
        const json: any = data.toJSON();

        assert.deepEqual(
            json.options.map((option: any) => [
                option.name,
                option.options.map((o: any) => [
                    o.name,
                    o.type,
                    o.required,
                    o.choices.map((choice: any) => [choice.name, choice.value]),
                ]),
            ]),
            ["in", "out"].map((name) => [name, [["feature", 3, true, [["UwU", "uwu"]]]]]),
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

    it("lists uwu first among the features you can opt out of", () => {
        assert.deepEqual(Object.keys(OPT_FEATURES), ["uwu"]);
    });

    it("opts you out, ends what is running, and says so privately", async () => {
        const { run, replies, calls, ended } = setup("out");

        await run();

        assert.deepEqual(calls, ["uwu:u1:true"]);
        assert.deepEqual(ended, ["u1"]);
        assert.equal(replies[0].content, "Opted out of UwU.");
        assert.equal(replies[0].flags, MessageFlags.Ephemeral);
    });

    it("opts you back in without ending anything", async () => {
        const { run, replies, calls, ended } = setup("in");

        await run();

        assert.deepEqual(calls, ["uwu:u1:false"]);
        assert.deepEqual(ended, []);
        assert.equal(replies[0].content, "Opted in to UwU.");
    });

    it("ignores a feature it does not know", async () => {
        const { run, replies, calls } = setup("out", "toString");

        await run();

        assert.deepEqual(calls, []);
        assert.equal(replies[0].flags, MessageFlags.Ephemeral);
    });
});
