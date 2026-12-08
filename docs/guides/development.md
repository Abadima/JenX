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

A listener is a file in `src/events/{eventName}/` exporting `name`, `once` and `execute`. Behaviour that several features share (a message handler) is a stage instead: a file in the event's folder exporting `priority` and `handle`, with nothing else to register:

```typescript
export const priority = 20; // lower runs first; the same priority runs together
export const handle = humansOnly((message: Message) => handleMine(message)); // true = handled, skip later priorities
```

Rules: `architecture/runtime.md`.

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
