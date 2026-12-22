# 0057. Notifications must stay

## Status

Accepted (2026-12-06), implemented. Inherited from the family catalog (notifications-must-stay), with the
deviations below.

## Context

Daybook's reminders, check-ins and failures nobody waits for are macOS notifications (`notify/mod.rs`). macOS
shows a new app's notifications as temporary banners, so a reminder posted while the owner is away disappears
unseen. No app can set the style itself; it can only notice and ask.

## Decision

- **The bundle asks for alerts.** `src-tauri/Info.plist` sets `NSUserNotificationAlertStyle` to `alert`, for
  both builds.
- **Daybook reads its settings** from the UserNotifications framework (Burrow's `burrow_tauri::notifications::read`:
  authorization status and alert style) and maps them to persistent, temporary, off, not asked or unknown
  (`Permission`; `notify/permission.rs` adds the launch notice). Every read blocks on the blocking pool, never the main thread, and gives up after
  3 s as unknown; outside an `.app` (`tauri dev`, tests) nothing is asked, because the framework stops a
  process without a bundle.
- **Where it shows.** Settings → Diagnostics → Permissions has a Notifications row, read each time the page
  shows and when the window comes back to the front. Anything but persistent (unknown aside) offers one
  button, `notifications:fix`: macOS's one-time question when it never asked, then Daybook's page in System
  Settings → Notifications (`x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=<bundle
  id>`). At launch, the same answer leaves the page a notice when reminders could go unseen.
- **The debug build** counts as persistent; `DAYBOOK_NOTIFICATIONS=temporary|off|not_asked` pretends a
  state, `system` asks macOS for the debug app's real settings (ADR 0033).
- `notifications:fix` doesn't navigate (it may show macOS's question), so a link can't run it (ADR 0056).
- **Deviations from the catalog:** Daybook has no start page with steps, so the launch notice stands in for
  it, and the answer is read when it is shown (launch, Diagnostics) instead of kept in Rust, polled on an
  interval and pushed as an event: nothing else shows it.
- Rejected: trusting the default; asking once at setup without checking again; only a status-bar mark
  (ADR 0052: none); polling while nothing shows the answer.

## Consequences

- A change in System Settings shows in Diagnostics when the window comes back to the front; a running app
  that was set to temporary later tells only through Diagnostics until the next launch.
- The launch notice is a toast in the Daybook window; after a hidden start (login) it may be gone before
  the window opens, and Diagnostics is what stays.
