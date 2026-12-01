import { useRef } from "react";
import type { MinuteRange, QuickLink } from "../../api";
import { clockTime, EVENT_WINDOWS, minutesOf } from "../../lib/linkRules";
import { NumberField, Row, Switch } from "./controls";
import { CommitInput, TimeRangeField } from "./fields";
import { PopUpButton } from "../menu/PopUpButton";

const NEW_TIME: MinuteRange = { from: 9 * 60, to: 17 * 60 };

/** A time window, set as a whole: both ends or none. A range that ends before it starts isn't saved. */
export function LinkTimeFields({ time, onChange }: { time: MinuteRange | null; onChange: (time: MinuteRange | null) => void }) {
  // Switching the time off and on again brings back the times you had.
  const last = useRef(time ?? NEW_TIME);
  if (time) last.current = time;
  const change = (range: { from: string; to: string }) => {
    const from = minutesOf(range.from);
    const to = minutesOf(range.to);
    if (from !== null && to !== null && from < to) onChange({ from, to });
  };
  return (
    <>
      <Switch anchor="link-rule-fields.time" label="Time" description="Only between these times of day." checked={!!time} onChange={(on) => onChange(on ? last.current : null)} />
      {time && (
        <Row anchor="link-rule-fields.between" label="Between" nested>
          <TimeRangeField label="Shows" from={clockTime(time.from)} to={clockTime(time.to)} onChange={change} />
        </Row>
      )}
    </>
  );
}

/** A meeting in today's calendar whose title contains the text, and when around it the link shows. */
export function LinkMeetingFields({ link, onChange }: { link: QuickLink; onChange: (patch: Partial<QuickLink>) => void }) {
  return (
    <>
      <Row anchor="link-rule-fields.meeting" label="Meeting">
        <CommitInput
          label="Meeting"
          className="link-input"
          placeholder="Only on days with a calendar event containing … (optional)"
          value={link.event ?? ""}
          onCommit={(event) => onChange({ event: event || null })}
        />
      </Row>
      {link.event && (
        <Row anchor="link-rule-fields.shows" label="Shows" nested>
          <PopUpButton label="Shows" value={link.eventWindow} options={EVENT_WINDOWS} onChange={(eventWindow) => onChange({ eventWindow })} />
        </Row>
      )}
      {link.event && link.eventWindow === "before" && (
        <NumberField anchor="link-rule-fields.minutes-before" label="Minutes before" value={link.leadMinutes} min={1} max={240} suffix="min" nested onCommit={(leadMinutes) => onChange({ leadMinutes })} />
      )}
    </>
  );
}
