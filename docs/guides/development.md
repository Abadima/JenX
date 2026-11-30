# Development

## Add a command

`src/commands/{category}/{command}/index.ts`:

```typescript
export const command = {
    name: "my-command",
    description: "Command description",
    types: ["chatInput"],
} as const;
```

`chatInput.ts`:

```typescript
import { SlashCommandBuilder, type ChatInputCommandInteraction } from "discord.js";

import { command } from "./index.js";

export const data = new SlashCommandBuilder()
    .setName(command.name)
    .setDescription(command.description);

export async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.reply("ok");
}
```

## Add an event

`src/events/{eventName}/index.ts` exports `name`, `once` and `execute`. To add behaviour to an existing event, add a helper (`export const event = false;` plus a handler) and call it from that event's `index.ts`, which stays thin: shared filters and dispatch only. Rules: `architecture/runtime.md`.

## Change the link assistant

`reference/message-assistant.md`.

## Tests

In `tests/`, TypeScript, `node:test` and `node:assert/strict` (never `bun:test`).

## Verify

```bash
bun run lint             # oxlint --fix, then oxfmt --write (src, tests, scripts, build.js)
bun test tests           # the suite
bunx --bun tsc --noEmit  # typecheck src (tests aren't type-checked)
bun run build            # tsc + oxlint --fix; check git diff after
```

`lint` prints warnings it can't fix without failing. Autofixes can change code (it once turned `value === NaN` into `isNaN(value)`), so typecheck and test after it.

Known issue: the `typecheck` and `test*` scripts use `tsconfig.test.json`, which doesn't exist, so CI's test step fails.
