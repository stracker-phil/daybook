# TimeTracker

Daybook never tracks time ([ADR 0022](adr/0022-daybook-drives-timetracker-through-its-cli.md)). TimeTracker
(`../timetracker`) owns timers and recordings; Daybook reads what it is timing and drives
it through its `timetracker` command line tool.

## The client

`timetracker/client.rs`: the `TimeTracker` trait (with `Watch` for the stream) is the only seam (tests use a fake); `Cli`
(`timetracker/cli.rs`) runs `timetracker … --json` (`settings.timetracker.path`, default `~/.local/bin/timetracker`; in debug builds the stand-in `scripts/dev/demo/timetracker`, [ADR 0033](adr/0033-the-debug-build-runs-on-demo-data.md)) with an 8 s timeout (`client::TIMEOUT`) and
maps the result (`client::reply_result`):

| Exit | Means | Error kind |
|---|---|---|
| 0 | done; stdout is the JSON reply (empty means `null`) | – |
| 1 | TimeTracker refused; its JSON error is on stdout | `timetracker_refused` |
| 2, "TimeTracker is not running" or "Could not reach…" | not running or hung | `timetracker_not_running` |
| 2, `error: …` | an older TimeTracker or bad words | `timetracker_refused` |
| no exit code, timeout | didn't answer | `timetracker_not_running` |
| can't start the tool | not installed | `timetracker_missing` |

Notes go as `--note=<text>`, so a note starting with `-` is never read as a flag; an id that starts with `-` is
refused before the run (`client::id_arg`, `invalid_input`). **Debug builds never send a
command that changes TimeTracker's data** (`timer start`, `timer stop`, `activity add`, `record`, `edit`, `delete`: anything
`client::changes_data` doesn't list as a read): they log it as a dry run, so a debug Daybook can't touch the owner's
real timers. Reads, `show` and `focus` run as usual. Every data-changing run is one line in the action log
(`logged::log_write`; a dry run a skipped one).

`timetracker/reply.rs` parses the replies (`timer status`, `projects --archived`, `status`, refusals, watch lines).

## Watching

`timetracker/follow.rs`: one background thread (`timetracker-watch`) keeps `timetracker watch --json` running;
`timetracker/watch.rs` reads a connection through the `TimeTracker` trait and decides when to try again. The reply first carries the
current timer and tracker, then one line per change: `timer` (the `TimerState`), `data` (`projects` reloads the
cached project list and rereads the timer), `tracker`. When the stream ends Daybook reconnects after a second when it had
lines, else with backoff (2, 4, 8, 16, 30 s; a minute while the tool is missing); an older TimeTracker without `watch` is polled with `timer status`
every 30 s instead. Changing the path reconnects at once. `cli.rs` keeps the first 64 KiB of the stream's stderr (the rest is drained) and
gives an ended stream 5 s to exit, and its stderr 5 s to close, before it is killed (`CliWatch::end`).

The state is `tt: available | notRunning | missing` and `timer: Option<TimerState>`, emitted as `timer_changed`
(`Tracking { tt, timer }`, `TimerChanged` in TypeScript); the tray, the rail and the Daybook window follow it.

## Linking projects

A Daybook project lists the TimeTracker projects it stands for (`timetrackerProjects`, Settings → Projects); in
TimeTracker a client such as Oscorp has several projects. The first time projects load, `link::auto_link` links
each Daybook project to the TimeTracker projects with its name or its client's name (case-insensitive) and sets
`timetracker.linked`; projects it can't match stay unlinked. Renames in TimeTracker follow (`follow_names`).
`current_project()` is the Daybook project, among the current context's projects, whose list holds the timer's
project; without a timer `tools::snapshot` falls back to the kept activity's project
([The activity overlay](#the-activity-overlay)).

## What Daybook shows

- **Menu-bar title** (`menu/title.rs`, README decision 6): only the icon and the context emoji while Working with a
  running timer (TimeTracker's own item shows it); `No timer` while Working without one; `Working` when TimeTracker
  isn't running or is missing; `Break · 12m` on a break; nothing for Off.
- **Sidebar, rail and tray:** they show `ToolState.activity`: the running timer, else the activity kept without
  one (`activity::current_view`). The Activity row and button read "Oscorp · note" (no elapsed time; the linked
  Daybook project's name when there is one); the rail's caption is the project; the tray's Activity part adds
  "(no timer)" to a kept activity.
- **Slack:** the Working text appends the current project ("9:00 - 18:00 | Oscorp") and follows a project change
  ([slack.md](slack.md)).
- **Links and Projects:** project rules in Settings → Links and the Projects tool's order use `current_project()`.
- **Open in TimeTracker:** `timetracker:show` (tray, palette, Daybook window) runs `timetracker show`; the family
  `timetracker:show:<YYYY-MM-DD>` shows another day.

Settings → Connections → TimeTracker shows the tool's path, whether TimeTracker runs (and its version) and Open TimeTracker.

| Command | Returns |
|---|---|
| `timetracker_info` | `TimeTrackerInfo { path, defaultPath, state, version }` (runs `status --json`) |
| `timetracker_projects { fresh }` | `TimeTrackerProjects { state, projects: TtProject[] }` (archived included) |
| `timetracker_timer` | `TimerChanged` (`Tracking`) |
| `timetracker_day { day }` | `TimeTrackerDay` ([The Activity tab](#the-activity-tab)) |
| `timetracker_focus` | –; starts or shows TimeTracker |

## The activity overlay

`activity/` (`activity:switch`, ⌘F2; family `activity:prefill:<project>:<note>[:<ttId>[:<tag>]]`) opens the sticky
`activity` overlay with `ActivitySession` (`session.rs`, pure): the prompt ("What are you working on?", or "Still on
Oscorp · QRS-6805?" for a check-in, from the current activity), the current context's Daybook projects
(`activity_projects`), each with its active linked TimeTracker projects (`tt_projects`; archived ones left out) and
`timerRow` when it links more than one, the project, timer project and note picked first (the prefill's, else the
timer's, else the kept activity's). `activity_suggestions` (`suggest.rs`, pure) lists the live call, today's events
since the timer started (at most 3), today's Jira tickets and recent timers (`recent.rs`, kept by `recent_timers.rs`; a pick
fills the Daybook project, the timer project, the note and the tag). The issue open in Taskboard
(`jira::taskboard_issue`: `taskboard current`, asked on the blocking pool each time the overlay loads its
suggestions, only with the Jira feature) heads the recent timers as `<key> · Taskboard` unless the running
timer's note already contains the key; a pick fills only the note.

**Recent timers** (`timetracker/latest.rs`): TimeTracker runs a timer Daybook starts as a stored suggestion
until the owner approves it (its ADR 0041), and `timer recent` lists only recordings. So `latest::recent`
merges `timer recent` with yesterday's and today's `suggestions`: stored ones with a project, except Daybook's
own records (source `Daybook`: calls, logged time), newest first by the start of their last span
(`lastUsedAt`), one per project, note and tag. The overlay, the menu and the status timer read it.

The overlay picks two things ([ADR 0028](adr/0028-overlays-follow-the-prototype.md)): the **activity** (a Daybook
project and a note) and the **timer** (a TimeTracker project, or none). The project's links decide the timer
(`pick::timer_project`):

| Linked TimeTracker projects | Timer |
|---|---|
| none | never a timer |
| one | always a timer on it |
| several | the one picked in the timer row, or "None" (the default) for no timer |

↵ (`activity_submit`, `pick.rs` `plan`, done by `commands::submit_pick`; ⇧⌘↵ sends `noTimer`, so the pick has no
timer whatever its project links):
- a timer project: `timer start <ttProjectId> --note=<note> [--tag=<tag>]` (the tag carried over, so TimeTracker
  continues today's recording);
- no timer (`Plan::NoTimer`): `timer stop` when one runs, else nothing;
- a check-in confirmed as it opened (`confirms`: the kept activity's project and note, and with several links the
  running timer's project) changes nothing (`Plan::Unchanged`), not even a timer on a project no Daybook project
  links; a check-in whose timer already runs on that project and note, or with no timer and none running, sends
  nothing either.

Then the pick becomes the current activity, and Working is set when the status was Break or Off (marked
`byActivity`, so the status change starts no timer of its own and sends no channel message). A TimeTracker error
keeps the overlay open with the typed text; "Open TimeTracker" starts it. Debug builds dry-run the start.

**The current activity** (`activity/current.rs`, `CurrentActivity` in `AppState`): the Daybook project and note
picked last, with or without a timer, kept in `activity.json` (`KeptActivity` for a day), so a restart keeps it.
It ends with the day (`get` drops one kept on an earlier day) and when the status becomes Off. It follows
TimeTracker's timer: a timer started or changed there sets it (`follow_timer`: its note, and the kept project
while that links the timer's project, else the first project linking it, else TimeTracker's name); a timer that
stops leaves it. The surfaces show the running timer, else the kept activity (`activity::current_view`,
`ToolState.activity`); a change of the kept activity alone announces `timer_changed` again
(`timetracker::announce_timer`), so they read it.

## Check-ins

`check_in.rs` (pure) decides on the scheduler's 15 s tick, in order: no check-in without a vault, outside Working, in a
context without the Status feature or with `checkInMinutes` 0, outside work hours, when paused today (`checkin:pause`,
the tray's "Pause Check-ins Today"; `checkins.json`, per day) or while TimeTracker isn't running; during a call the
count stops and starts again after it; while away it waits; when another overlay is open it tries again in 60 s;
else it opens the overlay in check-in mode. A timer change from TimeTracker or a context switch starts the count
again. The overlay's 60 s timeout counts only while it has focus and confirms nothing.

Recent timers are cached: the overlay asks again after 4 s, the tray, rail and palette after a minute; any timer
change drops the cache. The tray's Activity part (`menu/activity.rs`) shows the timer or TimeTracker's state, "Log
Activity…" (with recent timers as a submenu), "Stop Timer" while a timer runs (`timer:stop`: `timer stop`, so the
recording can be finished; the current activity stays) and the pause checkbox.

## The status drives the timer

`timetracker/drive.rs` follows `status_changed` while `timetracker.statusTimer` is on (Settings → Workday, "Start
and stop the timer"; on by default). `status_timer::timer_step` (pure) decides:

| Change | Timer | Does |
|---|---|---|
| the day's first Working (`first`) | any | no timer; `activity add --source daybook` marks "Starting workday" for 5 minutes in Daybook's activity lane (yesterday's last timer is no guess for today) |
| set by picking an activity (`byActivity`) | any | nothing (the pick started its timer) |
| Break or Off → Working | running | nothing |
| Break or Off → Working | idle or unknown | continues the last timer (`latest::recent`, limit 1, suggested timers included: same project, note and tag, so TimeTracker continues today's recording) when its project belongs to a current project; else opens the activity overlay (only in a context with the Status feature) |
| → Break or Off | running or unknown | `timer stop` |
| → Break or Off | idle | nothing |

The timer changing in TimeTracker never changes the status ([ADR 0019](adr/0019-daybook-owns-the-status.md)). When
TimeTracker isn't running the status still changes and a notification ("TimeTracker isn't running", "The timer wasn't
started." or "…stopped.") offers Open TimeTracker.

## Calls become suggestions

`timetracker/call_drive.rs` follows every call event in one task, with a minute tick and the final call, so they run
in turn ([ADR 0032](adr/0032-a-call-pauses-the-timer-and-shows-while-it-runs.md)).

**A call pauses the timer** (`call_timer.rs`, pure): a call that starts while Working, in a context with the Status
feature and with `timetracker.statusTimer` on, stops the running timer (`timer stop`) and keeps its project, note and
tag. When the call ends, `timer start` continues it, unless the status is no longer Working or another timer runs by
then. A call moving to another app (`Switched`) keeps it paused. Only Daybook's memory holds the pause: quitting during
a call doesn't resume the timer.

**The suggestion grows while the call runs.** `call_suggestion` (pure) checks, in order: the status is Working; the
context has the Status feature; the call (cut at midnight) lasts 3 minutes or more. Every call that passes goes to
TimeTracker ([ADR 0032](adr/0032-a-call-pauses-the-timer-and-shows-while-it-runs.md)): when the title (or, for a generic "Meeting", the
overlapping event's) names a current project by its name or a meeting word and that project is linked to TimeTracker,
on its first link; otherwise without a project. On the first minute tick the running call passes, Daybook sends
`timetracker record [--project <id>] --span <start>-<now> --note=<App> - <title> --source Daybook`: a stored
suggestion TimeTracker shows as "Suggested by Daybook" to approve; one without a project waits in TimeTracker's Day
view for the owner to pick one. Each minute after, `edit <id> --span <start>-<now>` moves its end (`client::extend`;
`logged::is_quiet` keeps these out of the action log), and the call's end moves it there.

**One call across restarts** (`split_calls.rs`, pure `SplitCalls`): an ended call waits 2 minutes; when the same app
(bundle id) is in a call again within them (a reconnect, breakout rooms), the new part continues it with the same
suggestion, from the first part's start and, unless it was "Meeting", with its title. A call moving to another app
ends the old one at once. The status counts as it was when the call ended.

**The final call** (`live_call::settle`, pure): one that was sent gets its final span, note and project
(`edit <id> [--project <id>] --span … --note=…`, "Suggestion updated" in the action log); one that was sent but no
longer passes (the status changed during the call) is dismissed (`delete <id>`); one not sent yet is recorded now, or
skipped with its reason. When TimeTracker isn't running a notification says the call wasn't sent. A debug build's dry
run stands in `dry-run` for the suggestion's id. Every outcome is logged.

## The Activity tab

The inspector's Activity tab shows TimeTracker's day read-only ([ADR 0043](adr/0043-the-activity-tab-shows-timetrackers-timesheet.md));
it is offered (`ToolState::offers_day_activity`, `HubView.activityTab`) in a context with the Status feature while
TimeTracker is installed. `timetracker_day { day }` runs `recordings <day> --json` and `suggestions <day> --json`
(`client::recordings`, `client::suggestions`; reads, so debug builds run them too) and returns
`TimeTrackerDay { state, activity }`: no `activity` while TimeTracker isn't running or is missing, an error when it
refuses.

`day/view.rs` (pure, `day_view`) builds `DayActivity` as TimeTracker's timesheet column shows the day
([ADR 0043](adr/0043-the-activity-tab-shows-timetrackers-timesheet.md)): the recorded total (TimeTracker's
durations, suggestions left out, formatted like TimeTracker: `1h 05m`, `45m`) and `cards` (`day/cards.rs`, pure):
one per recording and per suggestion, in the order their first span starts. A card's title is the note, else the
project ("No project" for a suggestion without one); under a note the subtitle is "Project | Client", else the
client. It carries the tag, its spans ("10:30–11:30, 12:00–now", the hover text), how many there are, the
duration, the project's colour and shade from the project list (graphite when unlisted), whether it runs, and on a
suggestion "Suggested by Slack: Oscorp". Rust sends every text, so the page builds none.

The page (`ActivityTab`, `ActivityCard`) fills each card from the project's shade with TimeTracker's tokens
(`--block-fill-*`, `--block-text-*` in the content palettes); suggestions sit on faded stripes. A click or ↵ on a
card runs the day's TimeTracker command (`HubView.timetracker`, below), which brings TimeTracker to the front on
that day.

**Reloads:** Rust remembers the day the tab asked for last and emits `activity_changed` when `day/reload.rs`
(`reloads`, pure) says so: a `watch` data line for recordings, rules, tags or projects of that day (or of no day;
projects after the colours reloaded), TimeTracker starting or quitting, and the timer changing while the tab shows
today. The page also reloads on a day change, on window focus and every minute while the tab shows.

`activity:showTab` ("Day Activity", in the menu-bar menu's Hub tool and the palette) shows the Daybook window and
emits `show_activity_tab`; the page opens the inspector on the tab. The tab (`inspectorTab`) is kept in
`ui_state.json`. The tab's toolbar link is
`HubView.timetracker` (`timetracker/commands.rs` `show_link`): "Open in TimeTracker" (`timetracker:show`) today, "Show <date> in
TimeTracker" (`timetracker:show:<YYYY-MM-DD>`, the date by `DateLocale::long_date` in the Mac's locale) on
another day.
