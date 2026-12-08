# Runtime

`kernel/load.ts` scans the compiled `build/` next to it, so the bot must run from build output.

## Commands

`src/commands/{category}/{command}/`:

- `index.js` exports `command` (`name`, `types`, optional `description`). No folder-name fallback, no default export.
- Each entry in `types` loads `<type>.js`, which exports `data` and `execute`. `CommandInteractions` in `kernel/types.ts` maps types to interactions; a new type goes there.
- `category` comes from the folder.

Only `chatInput` is dispatched. A `userContext` or `messageContext` command would register and never run.

## Events

Every file under `src/events/` is imported:

- `execute`: required for a listener. No default export.
- `name`: optional. The filename, or the folder for `index.js` (`messageCreate/index.js` is `messageCreate`).
- `once`: optional, default `false`.
- `priority` and `handle`: a stage instead of a listener (below).
- `event = false`: a helper. Never registered.

One file per responsibility. A file with `execute` is its own listener (the `interactionCreate` files).

The stages in one event folder (`messageCreate/`) share one listener: lower `priority` first, equal ones together, later priorities skipped once one returned true. A throwing stage is logged and the rest still run. Replies to the original message pass `failIfNotExists: false` (uwu may delete it); `humansOnly()` skips bots and webhooks (auto-delete, 10, doesn't use it).

## Registration

`register.ts` fails fast if `client.application` is missing, loads commands and events in parallel (load errors are logged and thrown once, in `load.ts`), fills the registry, registers listeners and publishes commands. Its listener wrapper is the single error boundary: handlers may throw without their own try/catch, and it logs with Logena.

## Shutdown

`lifecycle.ts`, wired in `bot.ts`. `register.ts` reports running handlers and ignores events once stopping. On SIGINT/SIGTERM or an uncaught exception or rejection:

1. Stop starting handlers.
2. Wait up to 5s for running ones.
3. Delete the prompts still waiting in `pendingPrompts`, from any feature (up to 1.5s), stop the heartbeat and `client.destroy()` (closes the gateway with 1000, so the bot goes offline at once), up to 3s in all.
4. Exit 0, or 1 after a crash, a failed close or a timeout.

A second signal exits at once. The 8s total fits Docker's default 10s stop grace; raise the container's stop timeout before `drainMs`/`closeMs`.
