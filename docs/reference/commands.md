# Commands

`src/commands/{category}/{command}/`: `index.ts` exports `command` (`name`, `description?`, `types`); `chatInput.ts` exports `data` (a `SlashCommandBuilder`) and `execute(interaction)`. Only slash commands are dispatched. Adding one: `guides/development.md`.

| Command | Does |
| --- | --- |
| `/ping` (utilities) | Embed with gateway latency and response time (how long the first `reply()` took) |
| `/h` (fun) | Replies "h" (placeholder) |
| `/uwu start [user] [minutes]` / `stop [user]` (fun) | Moderate Members by default (re-scopable). UwU a user (default: you) for 10 minutes, 60 at most; not bots, the owner, anyone opted out, or anyone whose top role is not below yours. The reply is private, so the person finds out by their messages changing; they can leave with `/opt out uwu`. Needs Manage Webhooks and Manage Messages in the channel. |
| `/opt in` / `/opt out` `<feature>` (utilities) | Opt in or out of a feature that involves you; `uwu` is the first. Opting out also ends what is running. Stored as ids in `<DATA_DIR>/opt-out.json`. |
| `/settings` (admin) | Opens a settings menu (below) |

## /settings

Server-only; Administrator by default (a server can re-scope it under Integrations). Each subcommand opens a private Components V2 menu; picking saves and redraws it.

| Subcommand | Menu |
| --- | --- |
| `degeneral` | Role select (clearing it turns Degeneral off), ignored channels (up to 5: nobody is asked there or in their threads), ignored roles (up to 5: people with one can never get access through the bot), Close/Reopen access, and "Post the Enter button in…" (a channel select). Refuses `@everyone` and integration-managed roles; warns when the bot lacks Manage Roles or its top role isn't above the chosen one. |
| `auto-delete` | One multi-select (up to 5 text or announcement channels): the selection is the config. Warns per channel missing View Channel or Manage Messages. |

Menus are stateless: a control's custom id is `settings:<area>:<action>`, the value is what was picked, and the menu is redrawn from the store. Add a setting with a control and a case, never by storing message ids. A Components V2 message can't go back to a classic one and has no `content` or embeds. Clicks are handled in `events/interactionCreate/settings.ts`, the menus in `features/<area>/menu.ts`.

## Degeneral access flow

1. Click **Enter Degeneral**: on a panel, or on the bot's reply to someone without the role who asks for it ("where is degen"). That reply deletes itself after a minute, or once its asker has the role.
2. An ephemeral message shows the server's notice verbatim, with no button.
3. After 5 seconds the green **I understand and agree** button appears.
4. Clicking it grants the role. The role and the open/closed state are read at click time, so changes apply to notices already open.

No DMs. The role is granted only at step 4.
