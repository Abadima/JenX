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
- **Events** are listeners (`name`, `once`, `execute`) or stages (`priority`, `handle`): the stages in one event folder share a single listener.
- **Features** hold matchers, stores and menus. Commands and events stay thin and call them.

## Flow

```
startup: login -> clientReady -> load commands + events -> register listeners -> publish commands
message: messageCreate stages by priority, until a priority handles it:
         auto-delete (10) -> uwu, AnimeX links and Degeneral prompt together (20)
```
