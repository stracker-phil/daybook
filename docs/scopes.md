# Remote endpoints and token scopes

Every remote endpoint Daybook calls, with the token scope it needs. `net.rs` is the only HTTP client, follows no redirects (its fallback client
included), refuses answers over 4 MiB (`NetError::TooLarge`) and talks only to `net::HOSTS` ([ADR 0020](adr/0020-network-only-to-listed-hosts.md)); `src-tauri/clippy.toml`
keeps `reqwest` inside it. A new endpoint adds its row here in the same commit; a new host also adds what it
receives to `net::HOST_USES`, which Settings → Privacy & Data shows.

## Slack (user token, `xoxp-…`)

The token is stored in the Keychain from Settings → Connections → Slack ([slack.md](slack.md)).

| Endpoint | Scope | Called by | Without the scope |
|---|---|---|---|
| `auth.test` | none | `SlackApi::auth_test`: Connect and Test (who the token belongs to) | — |
| `users.profile.set` | `users.profile:write` | `SlackApi::apply`: the status text, emoji and expiry | No status is set |
| `users.setPresence` | `users:write` | `SlackApi::apply`: away or auto | The status is set, presence isn't; Settings → Diagnostics says so once |
| `chat.postMessage` | `chat:write` | `post_message`, `post_reply`: the channel message, the day's message and its replies | Nothing is posted |
| `chat.update` | `chat:write` | `update_message`: the day's message as the day goes on | The message keeps its first text |

## Apple catalog (no token)

| Endpoint | Called by |
|---|---|
| `https://itunes.apple.com/search` | `music/catalog.rs`: the artist search for music entries |
