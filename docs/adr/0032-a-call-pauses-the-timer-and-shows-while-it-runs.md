# 0032. The status drives the timer; a call pauses it and shows in TimeTracker while it runs

## Status

Accepted (2026-10-29), implemented.

Updated (2026-12-06): folded in ADR 0023 (2026-10-27, the status drives the timer; calls are suggestions) and
ADR 0029 (2026-10-27, every call goes to TimeTracker, with or without a project). The status rules of 0023 and
the calls without a project of 0029 hold and are in the Decision; their earlier ways of sending a call are
under Rejected.

## Context

Daybook owns the status (Working, Break, Off; [ADR 0019](0019-daybook-owns-the-status.md)) and TimeTracker owns
time ([ADR 0022](0022-daybook-drives-timetracker-through-its-cli.md)). The owner wants Working to resume what they
were timing and Break and Off to stop it, without a second place to switch. Calls used to be logged into the note
as time; now they are evidence of what happened, and the owner wants complete tracking data that is easy to
review: a call that isn't in TimeTracker is time missing from the day. TimeTracker stores a suggestion without a
project, for the owner to pick one in its Day view.

A call used to reach TimeTracker only after it ended plus the 2-minute restart wait, while the timer kept running
through it. TimeTracker shows only the part of a suggestion no recording covers, so a call made while a timer ran
mostly never showed, and during the call TimeTracker still showed the timer from before.

## Decision

- **The status drives the timer.** A status change starts or stops TimeTracker's timer through its CLI: Working
  continues the last timer (or asks with the activity overlay when it doesn't fit the context), Break and Off stop
  it. TimeTracker's timer changing never changes Daybook's status. Settings → Workday → "Start and stop the
  timer" turns this and the call handling below off.
- **The call pauses the timer.** A call that starts while Working, in a context with the Status feature and with
  "Start and stop the timer" on, stops the running timer. When the call ends, Daybook starts the same project, note
  and tag again (TimeTracker continues today's recording), unless the status is no longer Working or another timer
  runs by then. A restart within 2 minutes pauses it again and merges into the same call.
- **Every call becomes a suggestion that grows while it runs.** Once the call passes the checks (Working, the
  Status feature, 3 minutes), Daybook records a stored suggestion (`record --source Daybook`) from the call's start
  to now, on the named project's first TimeTracker link, else without `--project`. It moves its end every minute
  (`edit ID --span`), and at the call's end moves it to the end. When the call is final it gets its final note and
  project; one that no longer passes (the status changed) is dismissed (`delete ID`). Daybook never records time
  itself.
- The Activity tab shows suggestions without a project as "No project".
- The minute updates stay out of the action log; the first record, the final update and a dismissal are logged.

## Rejected

- **Only calls that name a linked project, sent once finished** (0023, 2026-10-27): every other call was dropped,
  which left time missing from the day.
- **Every call sent once finished, after the 2-minute restart wait** (0029, 2026-10-27 to 2026-10-29): the timer
  ran on through the call, so the suggestion mostly hid behind the recording and showed only after the call.

## Consequences

- When TimeTracker isn't running, the status still changes and a notification says the timer wasn't changed.
- The call shows in TimeTracker's Day view within a few minutes and is no longer hidden behind the timer.
- Calls that name no project show up in TimeTracker's Day view as suggestions without a project; "Approve all"
  skips them until a project is picked. A project with several TimeTracker links gets its first one; the owner
  corrects it in TimeTracker.
- A call under 3 minutes still sends nothing, but it does pause the timer, so that time is left out of the recording.
- The pause is kept in memory: when Daybook quits during a call, the timer isn't resumed.
