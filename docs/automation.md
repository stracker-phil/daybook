# Automation: the CLI, links and the HTTP API

Other apps and scripts drive Daybook three ways, and all three run the same actions (`automation::run`) or a
command by its id. Errors never open a window: the CLI prints them, a link shows a notification, the HTTP API
answers with a status code.

## Actions

`automation/request.rs` (pure) reads an action and its parameters; `automation/mod.rs` runs it and adds the
current `state` to every answer.

| Action | Parameters | Does | Answer |
|---|---|---|---|
| `state` | – | – | the state below |
| `show` | – | shows the Daybook window without taking focus | `{}` |
| `status` | `status` (working, break, off), `note` | sets the status like the overlay, without opening it | `{ result: "set" \| "unchanged" }` |
| `slack` | `status` and `note`, or `emoji`, `text`, `presence` (auto, away) | sets only the Slack status, right away | `{ result: "set" }` |
| `command` | `id` | runs a bus command by id ([commands.md](commands.md)) | `{}` |

Errors: an unknown action is 404 (`Unknown action “x”. Actions: state, show, status, slack, command.`), an action
that needs a vault without one is 409 (`Choose your vault in the app’s Settings first.`; a command's own
`Flags::NEEDS_VAULT` is checked here so Settings never opens), an unknown command is 404, a bad parameter or a disabled
command is 400, anything that fails while running is 422. Every action but `state` is a line in the action log
(`Automation: <action>`).

`automation/state.rs`: `AutomationState` (camelCase) is `status`, `since` (`HH:MM`), `context`, `contextTitle`,
`call { app, title, since }`, `event { title, start, end }` (the one running now), `music { player, track }`
(`null` while Music is closed) and `waiting` (note changes waiting for today's note).

## The CLI

The running app parses the words (`cli/grammar.rs`, pure, a port of the prototype's grammar), because it knows
every command and each family's choices (`automation/cli.rs` `catalog`):
- Own words: `status <status> [note]`, `slack <status> [note]` or `slack custom <emoji> [text]`, `state`,
  `show`, `help [group]`, `commands`, `command <id>` (or `command --list`), and alone `focus`, `hide`, `quit`,
  `status` (the version and whether the window shows).
- Any registered command by the words of its id (`journal open` → `journal:open`); a family's argument matches a
  choice's word or title (`music play Focus` → `music:play:<id>`).
- `--help` anywhere prints the help for what was typed and runs nothing; `help --json` and `commands --json`
  print `[{ id, help }]`.
`cli/help.rs` builds the help text and the command list. See [backend.md](backend.md#cli-and-single-instance-handoff)
for the socket and the exit codes.

## Links

`daybook://<action>?<params>` takes the same actions, but a link changes nothing on its own
([ADR 0056](adr/0056-links-navigate-and-prefill.md), `automation/link.rs`):
- `daybook://show` and `daybook://state` run as from the CLI;
- `daybook://command?id=journal:open` runs only a command marked `navigates` (it opens a window, a panel view,
  a Settings page or a folder); any other is refused;
- `daybook://status?status=break&note=Lunch` and `daybook://slack?…` open the Daybook window with a confirm
  sheet naming the change (`link_question` event); it runs once the owner confirms (`link_answer`).

Debug builds answer `daybook-debug://` instead. A link that starts Daybook waits until the page has loaded. A
failure shows a notification.

## The HTTP API

`http_api/` serves `127.0.0.1:<port>` (`settings.api.port`, default 27180) while `settings.api.enabled` is on
([ADR 0021](adr/0021-a-local-http-api-with-guards.md)): `GET` or `POST /v1/<action>`, parameters from the query,
a JSON object or a form body; `/v1/stage/<verb>` serves Stage ([stage.md](stage.md)). `http_api/request.rs`
(pure) checks, in order:
- no `Origin` header and a `Host` of `127.0.0.1` or `localhost` with the port (403 otherwise, against browsers
  and DNS rebinding), before anything else;
- the method (405) and the path (404);
- the token: `Authorization: Bearer …`, `X-Daybook-Token`, or the prototype's `X-Companion-Token` and `?token=`
  (401 otherwise);
- the body: at most 16 KiB (413), never chunked (411), valid JSON or form (400).
At most 32 connections are served at once; more are dropped, so idle sockets can't use up the app's file
descriptors before the token is checked.
Answers are `{ "ok": true, …, "state": … }` or `{ "ok": false, "error": "…" }` with the status code.

The token lives in the Keychain (`http_api/token.rs`, account `api-token`, 64 hex digits); a token imported
from the prototype into `settings.json` moves there on the first start and leaves the file. Settings →
Automation shows the server's state (a taken port is reported), the port, the token with Copy and New Token,
and curl examples. Saving `api` restarts the server.
