# Modules

## Kernel (`src/kernel/`)

| File | Purpose |
| --- | --- |
| `lifecycle.ts` | `Lifecycle`: on SIGINT/SIGTERM or a crash, stops new handlers, drains running ones (5s), closes Discord (3s), exits; a second signal forces the exit |
| `cache.ts` | `leanCache()`: caches no messages, users or members except the bot's own |
| `prompts.ts` | `pendingPrompts`: the one registry for short-lived bot messages. `keep(message, lifetimeMs)` deletes it after that long; `release(id)` when its feature deletes it first; `clear()` at shutdown deletes every waiting prompt (capped at 1.5s). Holds at most 100, per-prompt `unref`'d timers. |
| `load.ts`, `loadFiles.ts` | Discover commands and events; enforce the file contracts and `event = false` |
| `register.ts` | Registers listeners and commands; the single listener error boundary; tracks handlers for `Lifecycle` |
| `registry.ts`, `types.ts` | In-memory command map; shared types |

`src/bot.ts`: loads `.env` outside production, builds the client, starts the heartbeat, registers `Lifecycle`, logs in. Login or registration failure exits 1.

## Events (`src/events/`)

| File | Purpose |
| --- | --- |
| `interactionCreate/commands.ts` | Dispatches slash commands; ephemeral reply when unknown |
| `interactionCreate/degeneral.ts` | Buttons `degeneral:enter[:asker]` and `degeneral:agree[:prompt]` |
| `interactionCreate/settings.ts` | Buttons and selects with ids `settings:*`, routed by area |
| `messageCreate/index.ts` | In order: auto-delete (stops there if it deleted), skip bots and webhooks, uwu (stops there if it replaced the message), AnimeX links, Degeneral prompt. One reply per message. |

Helpers in `messageCreate/` export `event = false` and are called from `index.ts`:

- `autodelete.ts`: deletes every message in an auto-delete channel, whoever sent it. Skips DMs and the bot's own. Already deleted (`10008`) counts as handled; other failures throw with the channel id.
- `animexlinks.ts`: claims the channel cooldown, replies with the embed, confirms the cooldown (releases it if the reply throws).
- `uwu.ts`: for someone in uwu mode, posts the uwu copy as them, then deletes the original. Leaves attachments, stickers, embeds, empty text and anything over 2000 characters alone. If the post fails the original stays.
- `degeneral.ts`: replies with the Enter button (kept in `pendingPrompts` for a minute, deleted sooner when the asker agrees) when a guild message *asks* for Degeneral (a mention inside a sentence doesn't count; the name alone does), Degeneral is on, the channel (or a thread's parent) isn't ignored, and the author lacks the role and has none of the ignored roles. Cheapest check first; roles are fetched because the member cache is off. One prompt per channel per 30 seconds and per person per 15 seconds; someone found to have the role is remembered for an hour without spending the channel's cooldown.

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
| `degeneral/request.ts` | `matchDegeneralRequest()`: the matcher engine configured for Degeneral. An ask is "where is / how do i get into / how do i talk in / can i join / why cant i see / i cant see" it (stray punctuation like "can;'t" is tidied first); the name must be the *goal* (`AFTER` lists what may follow it), so "degeneral memes" stays silent. The name as the *whole message* ("degen", "hey degeneral?") counts too; "lol degen" does not. |
| `degeneral/store.ts` | `DegeneralStore`: `<DATA_DIR>/degeneral.json`, `{ "<guildId>": { "roleId", "enabled": false, "ignored": [...], "ignoredRoles": [...] } }`, defaults omitted. `get()` never returns undefined; `update()` changes some settings. |
| `degeneral/menu.ts` | The `/settings degeneral` menu |
| `degeneral/flow.ts` | `enterDegeneral()` (notice, then the agree button after the delay), `agreeToDegeneral()` (grants the role via `guild.members.addRole`) |
| `uwu/uwuify.ts` | `uwuify()`: r/l to w, n+vowel to ny, love to wuv; each sentence ends in a face by mood (owo for questions and surprise, uwu for the rest), with seeded stutters and an opening action; mentions, emoji, links and code untouched |
| `uwu/locks.ts` | `UwuLocks`: who is in uwu mode per server, in memory, bounded, expiring; `stopAll(userId)` for every server |
| `opt/store.ts` | `OptStore` (`isOut`, `setOut`): `<DATA_DIR>/opt-out.json`, `{ "<feature>": ["<userId>"] }` |
| `opt/features.ts` | `OPT_FEATURES`: what `/opt` offers, with an `onOut` hook that ends what is running (uwu: `stopAll`) |
| `uwu/delivery.ts` | `RelocatingWebhook`: one webhook per server, moved to the message's channel (a thread goes through its parent) and queued per server. Swap it for a webhook per channel behind `UwuDelivery` if moving proves too slow. |
| `settings/menu.ts` | Shared menu pieces: the `settings:<area>:<action>` ids, `menuMessage()`, `ephemeral()`, the 5-channel limit |
| `health/heartbeat.ts` | Writes `<tmpdir>/jenx-healthy` every 15s while connected and returns a stop function; the Dockerfile `HEALTHCHECK` passes while it's under a minute old |

Stores serialize writes and write to disk before updating memory; a malformed file stops startup instead of being overwritten. The Degeneral notice is the server's own wording, pinned by `tests/features/degeneral/config.test.ts`.
