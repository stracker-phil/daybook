import { DraftField, Row, Switch } from "@burrow/ui";
import { useRef, type ReactNode } from "react";
import type { OpenEvent, Timing } from "../../api";
import { Checkbox, ControlRow } from "./controls";
import { TimeRangeField } from "./fields";

const NEW_DUE = { from: "09:00", to: "" };

/** The timing of a new routine or journal group. */
export const NEW_TIMING: Timing = { due: null, openOn: [], startMinutes: 30, skipWhenFocusPosted: false };

type EventChoice = { value: OpenEvent; label: string; detail?: ReactNode };

function EventChecks({ events, timing, onChange }: {
  events: EventChoice[];
  timing: Timing;
  onChange: (timing: Timing) => void;
}) {
  const toggle = (event: OpenEvent, on: boolean) => {
    const openOn = on ? [...timing.openOn, event] : timing.openOn.filter((e) => e !== event);
    onChange({ ...timing, openOn });
  };
  return (
    <div className="check-column">
      {events.map((event) => (
        <Checkbox key={event.value} label={event.label} checked={timing.openOn.includes(event.value)} onChange={(on) => toggle(event.value, on)}>
          {event.detail}
        </Checkbox>
      ))}
    </div>
  );
}

/**
 * When a routine or journal group is due, the events that make it pending and the ones that open it.
 * `contextEvent` names the context switch that counts for this item.
 */
export function TimingFields({ timing, contextEvent, onChange }: { timing: Timing; contextEvent: string; onChange: (timing: Timing) => void }) {
  const due = timing.due;
  // Switching the due time off and on again brings back the times you had.
  const lastDue = useRef(due ?? NEW_DUE);
  if (due) lastDue.current = due;
  const reminding: EventChoice[] = [
    {
      value: "start",
      label: "After starting work or a call,",
      detail: (
        <>
          <DraftField bare
            className="input number"
            type="number"
            aria-label="Minutes of work"
            min={0}
            max={240}
            disabled={!timing.openOn.includes("start")}
            value={String(timing.startMinutes)}
            onCommit={(minutes) => onChange({ ...timing, startMinutes: Math.round(Number(minutes)) })}
          />
          <span className="muted">min</span>
        </>
      ),
    },
    { value: "context", label: contextEvent },
  ];
  const opening: EventChoice[] = [
    { value: "meeting-start", label: "When a call starts" },
    { value: "meeting-end", label: "When a call ends" },
    { value: "break", label: "When back at the Mac during a break" },
    { value: "off", label: "On “Done for today”" },
  ];

  return (
    <>
      <Switch anchor="timing-fields.due"
        label="Due"
        description="From its due time it waits in the Daybook window until done or skipped (Settings → Reminders sets the order)."
        checked={!!due}
        onChange={(on) => onChange({ ...timing, due: on ? lastDue.current : null })}
      />
      {due && (
        <ControlRow nested>
          <TimeRangeField label="Due" from={due.from} to={due.to} openEnd onChange={(range) => onChange({ ...timing, due: range })} />
        </ControlRow>
      )}
      <Row anchor="timing-fields.reminds" label="Reminds you" description="Nothing opens; it waits like a due one." stacked>
        <EventChecks events={reminding} timing={timing} onChange={onChange} />
      </Row>
      <Switch anchor="timing-fields.skip-when-focus-posted"
        label="Skip once today's focus is written"
        description="For planning the day: no longer due or waiting once the focus list is in today's note."
        checked={timing.skipWhenFocusPosted}
        onChange={(on) => onChange({ ...timing, skipWhenFocusPosted: on })}
      />
      <Row anchor="timing-fields.opens-by-itself" label="Opens by itself" description="Only while something is still open, and never while you're away." stacked>
        <EventChecks events={opening} timing={timing} onChange={onChange} />
      </Row>
    </>
  );
}
