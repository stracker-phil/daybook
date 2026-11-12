import { useRef, type ReactNode } from "react";
import type { CalendarInfo, Context, Feature, MusicEntry, WorkHours } from "../../api";
import type { SettingsPageProps } from "../../registry/settingsPages";
import { ContextCalendars } from "./ContextCalendars";
import { ContextMusicFields } from "./ContextMusicFields";
import { AddButton, Checkbox, EntryFooter, Group, NumberField, Row, Switch, TextField } from "./controls";
import { CONTEXT_COLORS, ColorField, DaysField, TimeRangeField, titleOf } from "./fields";
import { listEditor } from "./listEditor";
import { useCalendarInfo } from "./useCalendarInfo";

const FEATURES: { id: Feature; label: string }[] = [
  { id: "status", label: "Status" },
  { id: "slack", label: "Slack status" },
  { id: "jira", label: "Jira" },
  { id: "routines", label: "Routines" },
];

/** Rust clamps `checkInMinutes` to 0…240 (`store/settings/contexts.rs`). */
const MAX_CHECK_IN_MINUTES = 240;

const NEW_WORK_HOURS: WorkHours = { days: [1, 2, 3, 4, 5], from: "09:00", to: "18:00" };


function WorkHoursRows({ context, onChange }: { context: Context; onChange: (patch: Partial<Context>) => void }) {
  const hours = context.workHours;
  // Switching work hours off and on again brings back the times you had.
  const last = useRef(hours ?? NEW_WORK_HOURS);
  if (hours) last.current = hours;
  return (
    <>
      <Switch anchor="contexts.work-hours"
        label="Work hours"
        description="Tinted in the Daybook window's timeline, e.g. your workday or until bedtime."
        checked={!!hours}
        onChange={(on) => onChange({ workHours: on ? last.current : null })}
      />
      {hours && (
        <>
          <Row anchor="contexts.days-and-hours" label="Days and hours" nested>
            <div className="work-hours">
              <DaysField label="Work days" days={hours.days} onChange={(days) => onChange({ workHours: { ...hours, days } })} />
              <TimeRangeField label="Work hours" from={hours.from} to={hours.to} onChange={(range) => onChange({ workHours: { ...hours, ...range } })} />
            </div>
          </Row>
          <Switch anchor="contexts.switch-automatically-during-work-hours"
            label="Switch automatically during work hours"
            description="Becomes current when the work hours start; a switch by hand holds until they start again."
            checked={context.autoSwitch}
            onChange={(autoSwitch) => onChange({ autoSwitch })}
          />
        </>
      )}
    </>
  );
}

function ContextCard({ context, scopes, calendars, music, railAtEdge, actions, onChange }: {
  context: Context;
  /** Rail → Show at the screen edge; off, no context shows the rail at the edge. */
  railAtEdge: boolean;
  scopes: string[];
  calendars: CalendarInfo | null;
  music: MusicEntry[];
  actions: ReactNode;
  onChange: (patch: Partial<Context>) => void;
}) {
  const toggle = (feature: Feature, on: boolean) => onChange({ features: on ? [...context.features, feature] : context.features.filter((f) => f !== feature) });
  return (
    <Group title={titleOf(context)}>
      <TextField anchor="contexts.name" label="Name" value={context.name} onCommit={(name) => name.trim() && onChange({ name: name.trim() })} />
      <TextField anchor="contexts.emoji" label="Emoji" description="Before the context's name everywhere, and in the menu bar." value={context.label} onCommit={(label) => onChange({ label })} />
      <Row anchor="contexts.features" label="Features" stacked>
        <div className="check-row">
          {FEATURES.map((feature) => (
            <Checkbox key={feature.id} label={feature.label} checked={context.features.includes(feature.id)} onChange={(on) => toggle(feature.id, on)} />
          ))}
        </div>
      </Row>
      {context.features.includes("status") && (
        <NumberField anchor="contexts.check-ins"
          label="Check-ins"
          description="While Working, asks what you're working on this long after the timer last changed; 0: never."
          suffix="min"
          min={0}
          max={MAX_CHECK_IN_MINUTES}
          value={context.checkInMinutes}
          onCommit={(minutes) => onChange({ checkInMinutes: Math.round(minutes) })}
          nested
        />
      )}
      <Row anchor="contexts.color" label="Color" description="Marks this context in overlays, the Daybook window and its timeline.">
        <ColorField label={`${context.name} color`} value={context.color} onChange={(color) => onChange({ color })} />
      </Row>
      <Row anchor="contexts.search-scope" label="Search scope" description="What search covers by default in this context.">
        <select className="input" aria-label="Search scope" value={context.searchScope} onChange={(e) => onChange({ searchScope: e.target.value })}>
          {scopes.map((scope) => (
            <option key={scope} value={scope}>
              {scope}
            </option>
          ))}
        </select>
      </Row>
      <WorkHoursRows context={context} onChange={onChange} />
      {calendars && <ContextCalendars info={calendars} chosen={context.calendars} onChange={(next) => onChange({ calendars: next })} />}
      <ContextMusicFields context={context} entries={music} onChange={onChange} />
      <Switch anchor="contexts.rail-at-the-screen-edge"
        label="Rail at the screen edge"
        description={railAtEdge ? "Resting the pointer at the screen edge shows the rail in this context." : "Turned off for every context in Rail → Show at the screen edge."}
        checked={railAtEdge && context.railAtEdge}
        disabled={!railAtEdge}
        onChange={(on) => onChange({ railAtEdge: on })}
      />
      <EntryFooter>{actions}</EntryFooter>
    </Group>
  );
}

function newContext(contexts: Context[]): Context {
  return {
    id: "",
    label: "",
    name: "New context",
    features: [],
    searchScope: "all",
    color: CONTEXT_COLORS.find((color) => !contexts.some((context) => context.color === color)) ?? "blue",
    workHours: null,
    autoSwitch: false,
    calendars: [],
    checkInMinutes: 15,
    music: { onCall: "lower", callVolume: 2, pauseWhenAway: true, resume: true, startWith: "" },
    railAtEdge: true,
  };
}

export function ContextsPage({ s, set }: SettingsPageProps) {
  const contexts = s.contexts;
  const scopes = [...new Set(["all", ...s.search.scopes.map((scope) => scope.name)])];
  const calendars = useCalendarInfo().data;
  const edit = listEditor(contexts, (next) => set({ contexts: next }));
  return (
    <>
      {contexts.map((context, i) => (
        <ContextCard
          key={context.id || i}
          context={context}
          scopes={scopes}
          calendars={calendars}
          music={s.music}
          railAtEdge={s.rail.enabled}
          actions={edit.actions(i, "Remove Context")}
          onChange={(patch) => edit.change(i, patch)}
        />
      ))}
      <AddButton label="Add Context" onClick={() => edit.add(newContext(contexts))} />
    </>
  );
}
