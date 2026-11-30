# Architecture

```
src/
├── bot.ts       client, intents, login, shutdown wiring
├── kernel/      loader, registry, lifecycle, cache
├── commands/    {category}/{command}/: slash commands
├── events/      listeners and helper modules
├── features/    the logic and state behind commands and events
└── services/    external API placeholders
```

File by file: `reference/modules.md`.

- **Kernel** discovers commands and events and registers them at `clientReady`. Nothing is registered by hand.
- **Commands** are a folder definition plus a per-type handler.
- **Events** are listeners (`name`, `once`, `execute`) or helpers (`event = false`) called from a sibling `index.ts`.
- **Features** hold matchers, stores and menus. Commands and events stay thin and call them.

## Flow

```
startup: login -> clientReady -> load commands + events -> register listeners -> publish commands
message: messageCreate/index.ts -> auto-delete (stops if it deleted) -> skip bots/webhooks
         -> AnimeX links -> Degeneral prompt
```
