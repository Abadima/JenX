# Configuration

## Environment

`.env`, from `.env.example`:

- `DISCORD_TOKEN`: required.
- `DATA_DIR`: optional, default `data/`. Holds `auto-delete.json` and `degeneral.json`. In Docker it's `/app/data`: mount a persistent volume there (Coolify: Persistent Storage) or settings reset on every deploy.
- `JENA_API_KEY`: unused placeholder.

## Intents

`Guilds`, `GuildMessages`, `MessageContent`. `MessageContent` is privileged: enable it under Bot > Privileged Gateway Intents, or `message.content` is empty and the message features stay silent. Nothing else is needed (buttons and menus are interactions).

## Permissions

- `/settings`: Administrator by default, server-only.
- Auto-delete: View Channel and Manage Messages in each channel.
- Degeneral: Manage Roles, with the bot's top role above the Degeneral role. Posting the Enter button needs View Channel and Send Messages in that channel; replying to asks needs Send Messages.

## Health check

The Dockerfile `HEALTHCHECK` passes while `/tmp/jenx-healthy` is under a minute old. The bot refreshes it every 15s, only while connected, so a dropped gateway or a blocked event loop turns the container unhealthy. Leave Coolify's own healthcheck off: it's HTTP, and the bot has no port.

## Memory

Measured with the real client and every listener (Bun 1.4.5, REST stubbed, every author new, 75 MB cgroup limit). Watch **anonymous memory**, which is what a container dashboard graphs. The ~40 MB of the Bun binary in `RSS` is file-backed and reclaimable.

| Load | Anonymous memory |
| --- | --- |
| Started and registered | ~30-34 MB |
| ~100 messages/s sustained | steady 31-36 MB, peak ~42 MB |
| 100,000 messages in seconds (worst case) | peak ~61 MB, back to ~39 MB |

- **Set a container memory limit.** Bun's JavaScriptCore reads the cgroup limit and collects harder near it. The same burst peaked at ~98 MB with no limit, because the heap is sized from the host's RAM.
- **75 MB** is a safe hard limit. **50 MB** holds normally, but a burst can get the container OOM-killed (exit 137, no clean disconnect): a target, not a limit.
- `discord.js` is ~21 MB of the startup figure, with no cheap way to trim it. `kernel/cache.ts` (no cached messages, users or members) is why memory doesn't grow.
- Not measured: a live TLS connection to Discord, and your real server sizes.
