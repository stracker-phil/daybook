import { EVENT_WINDOWS } from "../../../lib/linkRules";
import { PanelChoices, type PanelChoice } from "../parts";
import { FormRow } from "./FormRow";
import { toggled, type LinkDraft } from "./linkDraft";

/** Monday first; stored with 0 = Sunday. */
const DAYS: PanelChoice<number>[] = [
  { id: 1, label: "Mo" },
  { id: 2, label: "Tu" },
  { id: 3, label: "We" },
  { id: 4, label: "Th" },
  { id: 5, label: "Fr" },
  { id: 6, label: "Sa" },
  { id: 0, label: "Su" },
];

const TIMES: PanelChoice<string>[] = [
  { id: "any", label: "Any time" },
  { id: "between", label: "Between" },
];

const WINDOWS = EVENT_WINDOWS.map(({ value, label }) => ({ id: value, label }));

interface LinkRuleRowsProps {
  draft: LinkDraft;
  contexts: PanelChoice<string>[];
  projects: string[];
  onChange: (patch: Partial<LinkDraft>) => void;
}

/** The rules of a link that shows under When…: all that are set must match; every control keeps its place. */
export function LinkRuleRows({ draft, contexts, projects, onChange }: LinkRuleRowsProps) {
  const hasMeeting = draft.event.trim() !== "";
  const hasLead = hasMeeting && draft.eventWindow === "before";
  return (
    <>
      {contexts.length > 1 && (
        <FormRow label="Context">
          <PanelChoices wrap label="Context" choices={contexts} chosen={draft.contexts} onPick={(id) => onChange({ contexts: toggled(draft.contexts, id) })} />
        </FormRow>
      )}
      {projects.length > 0 && (
        <FormRow label="Project">
          <PanelChoices
            wrap
            label="Project"
            choices={projects.map((name) => ({ id: name, label: name }))}
            chosen={draft.projects}
            onPick={(name) => {
              const next = toggled(draft.projects, name);
              onChange({ projects: projects.filter((known) => next.includes(known)) });
            }}
          />
        </FormRow>
      )}
      <FormRow label="Days">
        <PanelChoices wrap label="Days" choices={DAYS} chosen={draft.days} onPick={(day) => onChange({ days: toggled(draft.days, day) })} />
      </FormRow>
      <FormRow label="Time">
        <PanelChoices label="Time" choices={TIMES} chosen={[draft.timed ? "between" : "any"]} onPick={(id) => onChange({ timed: id === "between" })} />
        <input type="time" className="link-form-small" aria-label="Shows from" disabled={!draft.timed} value={draft.from} onChange={(e) => onChange({ from: e.target.value })} />
        <span className="o3">to</span>
        <input type="time" className="link-form-small" aria-label="Shows until" disabled={!draft.timed} value={draft.to} onChange={(e) => onChange({ to: e.target.value })} />
      </FormRow>
      <FormRow label="Meeting">
        <input
          className="link-form-text"
          aria-label="Meeting"
          placeholder="Any, or one whose title contains…"
          value={draft.event}
          onChange={(e) => onChange({ event: e.target.value })}
        />
        <label className={hasLead ? "link-form-lead" : "link-form-lead slot-hidden"}>
          <input
            type="number"
            min={1}
            max={240}
            className="link-form-small"
            aria-label="Minutes before"
            disabled={!hasLead}
            value={draft.leadMinutes}
            onChange={(e) => onChange({ leadMinutes: e.target.value })}
          />
          <span className="o3">min before</span>
        </label>
      </FormRow>
      <FormRow label="">
        <PanelChoices label="Around the meeting" choices={WINDOWS} chosen={hasMeeting ? [draft.eventWindow] : []} disabled={!hasMeeting} onPick={(eventWindow) => onChange({ eventWindow })} />
      </FormRow>
    </>
  );
}
