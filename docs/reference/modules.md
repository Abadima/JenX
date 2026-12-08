# Modules

## Kernel (`src/kernel/`)

| File | Purpose |
| --- | --- |
| `lifecycle.ts` | `Lifecycle`: on SIGINT/SIGTERM or a crash, stops new handlers, drains running ones (5s), closes Discord (3s), exits; a second signal forces the exit |
| `cache.ts` | `leanCache()`: caches no messages, users or members except the bot's own |
| `prompts.ts` | `pendingPrompts`: the one registry for short-lived bot messages. `keep(message, lifetimeMs)` deletes it after that long; `release(id)` when its feature deletes it first; `clear()` at shutdown deletes every waiting prompt (capped at 1.5s). Holds at most 100, per-prompt `unref`'d timers. |
| `load.ts`, `loadFiles.ts` | Discover commands and events; enforce the file contracts (listener, stage, `event = false`) |
| `pipeline.ts` | `createPipeline()` runs an event's stages by `priority` (equal priorities together) until one handles it; `humansOnly()` skips bots and webhooks |
| `register.ts` | Registers listeners and commands; the single listener error boundary; tracks handlers for `Lifecycle` |
| `registry.ts`, `types.ts` | In-memory command map; shared types |

`src/bot.ts`: loads `.env` outside production, builds the client, starts the heartbeat, registers `Lifecycle`, logs in. Login or registration failure exits 1.

## Events (`src/events/`)

| File | Purpose |
| --- | --- |
| `interactionCreate/commands.ts` | Dispatches slash commands; ephemeral reply when unknown |
| `interactionCreate/degeneral.ts` | Buttons `degeneral:enter[:asker]` and `degeneral:agree[:prompt]` |
| `interactionCreate/settings.ts` | Buttons and selects with ids `settings:*`, routed by area |

The files in `messageCreate/` are stages (`priority`, `handle`): auto-delete first, and if it deleted the message nothing else runs; then uwu, the link answer and the Degeneral prompt together:

- `autodelete.ts` (10): deletes every message in an auto-delete channel, whoever sent it. Skips DMs and the bot's own. Already deleted (`10008`) counts as handled; other failures throw with the channel id.
- `animexlinks.ts` (20): claims the channel cooldown, replies with the embed, confirms the cooldown (releases it if the reply throws).
- `uwu.ts` (20): replaces a locked person's message with its uwu copy, posted as them, then deletes the original (if the post fails it stays). Skips attachments, stickers, embeds, empty or over-long text.
- `degeneral.ts` (20): replies with the Enter button (deleted after a minute, or sooner when the asker agrees) when someone without the role (or an ignored one) asks for Degeneral in a channel that isn't ignored. Roles are fetched (member cache is off) and role-holders are remembered for an hour. One prompt per channel per 30s and per person per 15s.

## Features (`src/features/`)

| Path | Purpose |
| --- | --- |
| `message-assistant/config.ts` | `ANIMEX_LINKS_CONFIG`: vocabulary, frames, weights, sections, embed copy |
| `message-assistant/engine.ts` | `createMatcher(config)`: the topic-independent matcher |
| `message-assistant/grammar.ts` | Request grammar shared by every topic: lead-ins, politeness, clause breakers, typo shorthand and guard list |
| `message-assistant/matcher.ts` | The AnimeX instance: `matchAnimeXLinks()`, `repairOptions()`, `normalize()` |
| `message-assistant/typo.ts` | What counts as a finger slip (keyboard layout) |
| `message-assistant/cooldown.ts` | `ChannelCooldown`: expiry map with in-flight reservations, pruning and release |
| `auto-delete/store.ts` | `AutoDeleteStore` (`has`, `list`, `set` replaces the whole set): `<DATA_DIR>/auto-delete.json`, `{ "<guildId>": ["<channelId>"] }` |
| `auto-delete/menu.ts` | The `/settings auto-delete` menu |
| `degeneral/config.ts` | `DEGENERAL_CONFIG` (notice, 5s read delay, prompt lifetime, labels, cooldowns) and the button id helpers `degeneralId()` / `parseDegeneralId()` |
| `degeneral/request.ts` | `matchDegeneralRequest()`: the matcher engine for Degeneral. Asks like "where is / how do i get into / can i join / i cant see" it match, and so does the name alone ("degen"); "degeneral memes" and "lol degen" don't. |
| `degeneral/store.ts` | `DegeneralStore`: `<DATA_DIR>/degeneral.json`, `{ "<guildId>": { "roleId", "enabled": false, "ignored": [...], "ignoredRoles": [...] } }`, defaults omitted. `get()` never returns undefined; `update()` changes some settings. |
| `degeneral/menu.ts` | The `/settings degeneral` menu |
| `degeneral/flow.ts` | `enterDegeneral()` (notice, then the agree button after the delay), `agreeToDegeneral()` (grants the role via `guild.members.addRole`) |
| `uwu/uwuify.ts` | `uwuify()`: r/l to w, n+vowel to ny, love to wuv; faces by mood (owo for questions and surprise, uwu otherwise), seeded stutters and actions; mentions, links, emoji and code untouched |
| `uwu/locks.ts` | `UwuLocks`: who is in uwu mode per server, in memory, bounded, expiring; `stopAll(userId)` for every server |
| `opt/store.ts` | `OptStore` (`isOut`, `setOut`): `<DATA_DIR>/opt-out.json`, `{ "<feature>": ["<userId>"] }` |
| `opt/features.ts` | `OPT_FEATURES`: what `/opt` offers, with an `onOut` hook that ends what is running (uwu: `stopAll`) |
| `uwu/delivery.ts` | `RelocatingWebhook`: one webhook per server, moved to the message's channel and queued per server; swap it behind `UwuDelivery` if moving is too slow |
| `settings/menu.ts` | Shared menu pieces: the `settings:<area>:<action>` ids, `menuMessage()`, `ephemeral()`, the 5-channel limit |
| `health/heartbeat.ts` | Writes `<tmpdir>/jenx-healthy` every 15s while connected and returns a stop function; the Dockerfile `HEALTHCHECK` passes while it's under a minute old |

Stores serialize writes and write to disk before updating memory; a malformed file stops startup instead of being overwritten. The Degeneral notice is the server's own wording, pinned by `tests/features/degeneral/config.test.ts`.
