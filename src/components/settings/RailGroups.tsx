import type { Rail, RailCallEdge, RailCallPosition, RailEdges, RailHighlight, RailPosition, RailShape, RailSize, RailSpan, RailTheme } from "../../api";
import type { SettingsPageProps } from "../../registry/settingsPages";
import { runBusCommand } from "../../state/requests";
import { Group, Row, Segmented, Switch } from "./controls";
import { PopUpButton } from "../menu/PopUpButton";

const EDGE_LABELS: Record<RailEdges, string> = { right: "Right", left: "Left", both: "Both" };
const SPAN_LABELS: Record<RailSpan, string> = { full: "Whole edge", rail: "Beside the rail" };
const SHAPE_LABELS: Record<RailShape, string> = { pill: "Pill", docked: "Docked", floating: "Floating icons" };
const HIGHLIGHT_LABELS: Record<RailHighlight, string> = { tinted: "Tinted", filled: "Filled", gray: "Gray" };
const POSITION_LABELS: Record<RailPosition, string> = { center: "Centered", top: "Top", bottom: "Bottom", pointer: "At the pointer" };
const CALL_POSITION_LABELS: Record<RailCallPosition, string> = { top: "Top", center: "Centered", bottom: "Bottom" };

/** A segmented control's options, in the order of its labels. */
const optionsOf = <T extends string>(labels: Record<T, string>) => Object.keys(labels) as T[];

const THEMES: RailTheme[] = ["system", "light", "dark"];
const SIZES: RailSize[] = ["compact", "regular", "large"];
const CALL_EDGES: RailCallEdge[] = ["left", "right"];

type Presets = readonly (readonly [number, string])[];

const TRIGGER_WIDTHS: Presets = [
  [1, "Very edge (1 pt)"],
  [2, "Narrow (2 pt)"],
  [6, "Medium (6 pt)"],
  [12, "Wide (12 pt)"],
  [24, "Extra wide (24 pt)"],
];
const SHOW_DELAYS: Presets = [
  [0, "Instantly"],
  [100, "0.1 s"],
  [200, "0.2 s"],
  [400, "0.4 s"],
  [700, "0.7 s"],
];
const HIDE_DELAYS: Presets = [
  [300, "0.3 s"],
  [700, "0.7 s"],
  [1500, "1.5 s"],
  [3000, "3 s"],
];
const TOOLTIP_DELAYS: Presets = [
  [0, "Instantly"],
  [150, "Short"],
  [300, "Normal"],
  [600, "Long"],
];

/** A number from a few presets; a value set elsewhere shows as its own entry. */
function Preset({ label, anchor, description, value, presets, unit, disabled, onChange }: {
  label: string;
  anchor: string;
  description?: string;
  value: number;
  presets: Presets;
  unit: string;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const options = presets.some(([preset]) => preset === value) ? presets : [...presets, [value, `${value} ${unit}`] as const];
  return (
    <Row label={label} anchor={anchor} description={description} disabled={disabled}>
      <PopUpButton
        className="preset"
        label={label}
        value={String(value)}
        disabled={disabled}
        options={options.map(([option, text]) => ({ value: String(option), label: text }))}
        onChange={(option) => onChange(Number(option))}
      />
    </Row>
  );
}

const toggleRail = () => runBusCommand("rail:toggle", "Couldn't show the rail");

/** Appearance → Rail, Showing the Rail, Rail look and Rail tooltips. */
export function RailGroups({ s, set }: SettingsPageProps) {
  const rail = s.rail;
  const change = (patch: Partial<Rail>) => set({ rail: { ...rail, ...patch } });
  const edgeOff = !rail.enabled;
  const noCall = !rail.showDuringMeetings;
  return (
    <>
      <Group
        title="Rail"
        anchor="rail"
        description="A bar of tools at the screen edge: status, tools, journal progress, links and music. It works over full-screen apps and never takes focus."
      >
        <Row anchor="rail.try-it" label="Try it" description="Shows the rail on this screen so you can see changes as you make them; again hides it.">
          <button type="button" className="btn" onClick={toggleRail}>
            Show or Hide the Rail
          </button>
        </Row>
      </Group>
      <Group anchor="rail.showing-the-rail" title="Showing the Rail">
        <Switch anchor="rail.show-at-the-screen-edge"
          label="Show at the screen edge"
          description="Rest the pointer at the edge to slide it in. The rail shortcut works either way."
          checked={rail.enabled}
          onChange={(enabled) => change({ enabled })}
        />
        <Segmented anchor="rail.edges"
          label="Edges"
          description="With both, it opens on the edge you came to; the shortcut opens it on the side of the screen the pointer is on."
          options={optionsOf(EDGE_LABELS)}
          labels={EDGE_LABELS}
          value={rail.edges}
          onChange={(edges) => change({ edges })}
        />
        <Preset anchor="rail.trigger-zone"
          label="Trigger zone"
          description="How close to the edge the pointer has to be. Wider is easier where another screen continues past the edge."
          value={rail.triggerWidth}
          presets={TRIGGER_WIDTHS}
          unit="pt"
          disabled={edgeOff}
          onChange={(triggerWidth) => change({ triggerWidth })}
        />
        <Segmented anchor="rail.trigger-along"
          label="Trigger along"
          description="Beside the rail keeps the rest of the edge free, e.g. for scroll bars and hot corners."
          options={optionsOf(SPAN_LABELS)}
          labels={SPAN_LABELS}
          value={rail.triggerSpan}
          disabled={edgeOff || rail.position === "pointer"}
          onChange={(triggerSpan) => change({ triggerSpan })}
        />
        <Preset anchor="rail.show-after"
          label="Show after"
          value={rail.showDelay}
          presets={SHOW_DELAYS}
          unit="ms"
          disabled={edgeOff}
          onChange={(showDelay) => change({ showDelay })}
        />
        <Preset anchor="rail.hide-after"
          label="Hide after"
          value={rail.hideDelay}
          presets={HIDE_DELAYS}
          unit="ms"
          onChange={(hideDelay) => change({ hideDelay })}
        />
        <Switch anchor="rail.keep-it-visible-during-meetings"
          label="Keep it visible during meetings"
          description="While a call is detected (Workflows → App triggers), the rail stays on screen."
          checked={rail.showDuringMeetings}
          onChange={(showDuringMeetings) => change({ showDuringMeetings })}
        />
        <Segmented anchor="rail.edge-during-a-call"
          label="Edge during a call"
          description="A rail kept for a call sits on this edge, whatever Edges says."
          options={CALL_EDGES}
          value={rail.callEdge}
          disabled={noCall}
          onChange={(callEdge) => change({ callEdge })}
        />
        <Segmented anchor="rail.position-during-a-call"
          label="Position during a call"
          description="Where on that edge, instead of Position below."
          options={optionsOf(CALL_POSITION_LABELS)}
          labels={CALL_POSITION_LABELS}
          value={rail.callPosition}
          disabled={noCall}
          onChange={(callPosition) => change({ callPosition })}
        />
      </Group>
      <Group anchor="rail.rail-look" title="Rail look" description="The rail and its tooltips follow these.">
        <Segmented anchor="rail.appearance" label="Appearance" options={THEMES} value={rail.theme} onChange={(theme) => change({ theme })} />
        <Segmented anchor="rail.shape"
          label="Shape"
          description="Pill floats beside the edge, Docked sits flush against it, Floating icons drops the bar: each tool is its own round button."
          options={optionsOf(SHAPE_LABELS)}
          labels={SHAPE_LABELS}
          value={rail.shape}
          onChange={(shape) => change({ shape })}
        />
        <Segmented anchor="rail.size" label="Size" options={SIZES} value={rail.size} onChange={(size) => change({ size })} />
        <Segmented anchor="rail.hover-highlight"
          label="Hover highlight"
          description="The button under the pointer, in your accent colour or grey."
          options={optionsOf(HIGHLIGHT_LABELS)}
          labels={HIGHLIGHT_LABELS}
          value={rail.highlight}
          onChange={(highlight) => change({ highlight })}
        />
        <Segmented anchor="rail.position"
          label="Position"
          description="Where on the edge it appears. At the pointer centres it where you entered the edge."
          options={optionsOf(POSITION_LABELS)}
          labels={POSITION_LABELS}
          value={rail.position}
          onChange={(position) => change({ position })}
        />
        <Switch anchor="rail.captions"
          label="Captions"
          description="Short lines under the icons: break minutes, journal progress, link count."
          checked={rail.captions}
          onChange={(captions) => change({ captions })}
        />
        <Switch anchor="rail.fade-when-idle"
          label="Fade when idle"
          description="A rail that stays (shortcut, meeting) fades back while the pointer is elsewhere and comes back when you point at it."
          checked={rail.fadeWhenIdle}
          onChange={(fadeWhenIdle) => change({ fadeWhenIdle })}
        />
      </Group>
      <Group anchor="rail.rail-tooltips" title="Rail tooltips">
        <Preset anchor="rail.first-tooltip-after"
          label="First tooltip after"
          description="Moving along the rail then shows the next ones at once."
          value={rail.tooltipDelay}
          presets={TOOLTIP_DELAYS}
          unit="ms"
          onChange={(tooltipDelay) => change({ tooltipDelay })}
        />
        <Switch anchor="rail.show-choices-in-tooltips"
          label="Show choices in tooltips"
          description="Contexts, playlists and links right in the tooltip, to pick without opening anything."
          checked={rail.hoverMenus}
          onChange={(hoverMenus) => change({ hoverMenus })}
        />
      </Group>
    </>
  );
}
