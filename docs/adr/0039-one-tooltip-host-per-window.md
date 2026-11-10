# 0039. One tooltip host per window

## Status

Accepted (2026-11-10). Inherited from Taskboard (`components/TooltipHost.tsx`, its `docs/ux.md` → Tooltips).

## Context

Daybook showed about 70 native `title` tooltips: macOS's small, slow bubble, with its own delay, and one that
can stay hanging after its window is hidden or an overlay opened over it.

## Decision

`components/TooltipHost.tsx`, mounted once in the Daybook window, Settings, the overlay panel and the
quick-notes editor, takes over every `title`: a styled bubble after 450 ms, at once while moving between
controls, on keyboard focus, hidden by a press, a key, the wheel or leaving the window. Text cut off with an
ellipsis shows in full the same way. Components keep writing `title`; the host moves it to `data-tooltip` (an
icon-only control keeps it as `aria-label`). The rail keeps its own tooltip window
([windows.md](../windows.md#the-rail)).

## Alternatives

- **Native tooltips:** no code, but the inconsistent delay and the hanging bubble stay.
- **A `<Tooltip>` wrapper per control:** 70 call sites to change, and each new control must remember it.

## Consequences

- Every `title` gets the same look and timing without touching the components.
- A tooltip can't leave its window: near the panel's edge it is clamped inside.
