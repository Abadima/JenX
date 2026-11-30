# Integrations

Only Discord so far. `src/services/` holds empty placeholders for a planned AnimeX API (search, favorites) and Jena API (account linking); nothing reads `JENA_API_KEY`.

## Discord

- Intents: `Guilds`, `GuildMessages`, `MessageContent` (privileged: enable it in the Developer Portal).
- Presence: online, "Watching Frieren on AnimeX".
- Cache: lean, so no messages, users or members except the bot's own (`src/kernel/cache.ts`).
- Events: loaded from `src/events/`; see `modules.md`.
- Env: see `guides/configuration.md`.
