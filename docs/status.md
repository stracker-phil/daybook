# Status

`src-tauri/src/status/`. Working, Break and Off are Daybook's own state ([ADR 0019](adr/0019-daybook-owns-the-status.md)):
the owner sets them, Daybook remembers them, and other features react to a change. The daily note is never
read for the status and no status writes a line into it. Status UI shows only in contexts with the `status`
feature; the commands work in every context, so Off can still be set after switching away.

| File | Holds |
|---|---|
| `mod.rs` | `set_status`, `set_working_by_activity`, `StatusChanged`, `status_label`, `status_trigger` (the action log's title), `status_set`, the commands, the minute tick |
| `memory.rs` | `StatusMemory`, `Statuses` (`status-memory.json`), `is_status_change` |
| `request.rs` | the overlays' args: `status_request`, `StatusRequest`, `EndOfDayCheck`, `OfferOff`; `toggled`, `offers_off` |

## Memory

`status-memory.json` in the config dir: `{ date: "YYYY-MM-DD", status, since: "HH:MM", workedToday }`, the
shape the prototype import writes. `Statuses::today(now)` is the memory if it is from today, else a new day
without a status ("No status yet"). `since` is the time the status was set, so it survives a restart.
`workedToday` tells the day's first Working apart.

## The change rule

`is_status_change(current, next)`: picking the status you have changes nothing; the first status of a day always
counts, even when it matches yesterday's last. `Statuses::set` applies it: an unchanged pick returns `None` and
nothing happens (no event, no message, nothing sent).

## `status_changed`

`set_status(app, status, message, end_of_day, message_sent)` remembers the status, then emits `status_changed`
with a `StatusChanged { previous, next, first, since, message, endOfDay, messageSent, byActivity }`: `previous`
is `None` for the day's first status, `first` marks the day's first Working, `message` is the channel message as
confirmed in the overlay (empty: none), `endOfDay` the end-of-day check's answer when going Off (`done`,
`incomplete`), `messageSent` that the message already went out with the end-of-day reply. Picking an activity
during a break or after the day sets Working through `set_working_by_activity`: no message, and `byActivity`
tells TimeTracker's drive that the activity starts the timer itself. Then it logs the change in the action log
and refreshes the menu-bar item.

Listeners:

| Who | Does |
|---|---|
| the Daybook window | reloads `hub_view` (the sidebar's status row) |
| `slack::install` (`app.listen(STATUS_CHANGED_EVENT, …)`) | the Slack status and the channel message ([slack.md](slack.md)) |
| `music::install` (automation) | pauses or starts music on Break, Done for today and the first Working ([music.md](music.md#automation)) |
| `timetracker::drive` | starts or stops TimeTracker's timer ([timetracker.md](timetracker.md#the-status-drives-the-timer)) |
| `wizard::install` | opens what the first Working or Done for today opens ([routines.md](routines.md#the-wizard)) |
| `activity::install` | Off forgets the activity picked without a timer, so the next Working starts fresh |

## The overlay

`status:working`, `status:break` and `status:off` open the overlay view `status` with that status picked;
`status:toggle` (the `toggleStatus` hotkey, ⌘F1; the sidebar row; the menu's Change Status…) picks Break while
Working, else Working. The same request again closes it. The args are a `StatusRequest`:

- `status` (picked), `current` (marked Current);
- `messages`: the suggested message per status from `statusMessages`; the day's first Working suggests
  `firstWorking` when it is set;
- `endOfDay`: the check's reminder, question and link, while `endOfDay.enabled` and the Off workflow
  (`slack.manualWorkflows.off`) are on;
- `endOfDayList`: going Off asks for the end-of-day list first.

The page (`src/windows/panel/StatusView.tsx`) keeps the keyboard in the message field: ↑↓ or ⌘1–3 pick, ↵ or
a click sets; a held ↵ sets once, and nothing else is set while a status is on its way. The suggested message follows the pick; typed text stays. Going Off first shows the end-of-day list
(`EndOfDayListStep`, when `endOfDayList`: the focus list goes to Slack and today's reply hasn't gone out) with
the focus list to tick and extend: ⌘↵ continues with the list, ⇧⌘↵ without it. Then, with a check,
`EndOfDayStep`: the reminder and the question (numbered when both exist), Open for the link, Yes (Y) and Not
yet (N); it asks `panel_keep_open`, so the overlay stays while the owner checks the link elsewhere. Esc cancels
and sends nothing. Setting calls `status_set(status, message, endOfDay, endOfDayList)`, which sets the status and
closes the overlay, also when nothing changed. With a list it first writes the list to today's note and posts the
end-of-day reply ([slack.md](slack.md#the-days-message)); the message then goes out as its last paragraph
(`messageSent`), not again on its own. When that reply fails the status stays and the overlay shows the error.

## Offer-off

Leaving a context with the `status` feature for one without while Working (`offers_off`) asks whether to go
Off:

- by hand (switcher, menu, `mode:<id>`): the switcher becomes the `offer-off` view (`OfferOffView`): "Set to
  Off" runs `status:off` (the status overlay, so the end-of-day check comes first), "Keep Working" closes;
- by work hours: the notification "Switched to …" says "You're still set to Working." and offers a Set to Off
  button (`notify::show_with_actions`; a button's id is the command it runs).

## Surfaces

- **Sidebar row** (`hub/tools.rs`): the status label ("Working and present", "Taking a break", "Done for
  today", "No status yet"), the time it was set, and a dot (`HubView.status`: green, orange, grey, a ring).
- **Menu-bar title** (`menu/title.rs` `menu_bar_title`): the context's label, then for Working nothing while
  TimeTracker runs a timer (its own item names it), `No timer` while it runs none and `Working` without
  TimeTracker; `Break · 12m` on a break; nothing for Off or before the first status, nor in a context without the
  feature. `status::start` refreshes
  the item every minute, so the break minutes move.
- **Menu-bar menu**: "Status: Working" ("Done for Today", "Not set yet") with Change Status… and the three
  statuses as radio items.
- **Palette**: the statuses from the menu (`Status: Break`); not the toggle.

## Settings

Settings → Workday (`WorkdayPage.tsx`): "When you pick a status" switches each status's workflow
(`slack.manualWorkflows`) and edits its suggested message (`statusMessages`, with the first Working of the day);
Off's "Ask first" switches the end-of-day check. "End-of-day check" edits its reminder, question, link and the
messages for yes and not yet (`{message}` is the channel message).
