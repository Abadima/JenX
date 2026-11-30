# JenX - Rules

How to work here, not what exists. Don't edit this file when features change: the code and `docs/` describe what exists.

## Working

- **Keep it simple.** Smallest change that solves the problem. Reuse what exists before adding anything. No speculative options, layers or features.
- **Short and sweet.** Comments say *why*, in a line. Docs, UI text, PR descriptions and replies too: say it once, no filler. A settings menu is a title and its controls, not paragraphs.
- **Tests first.** Write the test before the code, and test behaviour (what goes in, what comes out or happens), not how the code is laid out. A bug fix starts with a test that fails.
- **Prove it.** Tests, `tsc` and `oxlint` pass before it's done. Say what you didn't verify.
- **Docs.** When behaviour changes, update the matching file in `docs/` in a line or two.

## Performance and reliability

Always maintained.

- Memory is budgeted: target 50 MB, hard cap 75 MB. Bound and prune every in-memory structure. Never cache messages, users or members (`src/kernel/cache.ts`).
- Hot paths (`messageCreate`) do the cheapest check first and no I/O unless a message qualifies.
- A handler may throw (the kernel logs it) but must not leave half-done state: release reservations on failure, write files atomically.
- Shutdown stays clean: long work is tracked so it can drain, and no timer keeps the process alive. A short-lived message the bot posts (a prompt) is registered with `pendingPrompts` so it deletes itself and is cleaned at shutdown.
- Measure, don't guess, when touching memory or latency.

## Security and data

- Secrets (`DISCORD_TOKEN`, `.env`) never go in code, tests, logs, commits or PRs. Tests and fixtures use fake IDs.
- Persist only what's needed: IDs and settings as JSON under `DATA_DIR`, never message content or personal data. `data/` is never committed. A malformed data file stops startup instead of being overwritten.
- Least privilege. Check what the bot can do before doing it, validate everything from an interaction (ids, roles, channels), and never put user text in a regex, a path or a mention (use `allowedMentions`).
- No unsolicited DMs.

## Git

- The owner (Abadima) decides how they commit and push.
- Everyone else, AI agents included: branch, open a PR, and wait for the owner's approval. Never push to `main`, force-push, or merge your own PR.
- Agents commit or push only when asked.
- Small, focused commits with a clear message. No secrets, no `data/`.

## Basics

- TypeScript (strict, ESM), discord.js v14, Bun. 4-space indent, double quotes, semicolons, relative imports end in `.js`.
- The bot runs `build/`, not `src/`: `bun run build`, then restart. Commands and events are discovered from the filesystem; never register them by hand.
- `bun test tests` runs the suite with `node:test` and `node:assert/strict` (never `bun:test`).
- `bun run lint` auto-fixes with oxlint and oxfmt (`.oxfmtrc.json`). Run it before committing, then typecheck and test again: autofixes can change code. `bun run build` also runs `oxlint --fix`.
- Runtime dependencies stay minimal; adding one needs a reason.
