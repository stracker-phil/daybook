import { AccentRow, Group, PopUpButton, Row, SchemePicker, TextSizeRow } from "@burrow/ui";
import { ACCENTS, type Scheme } from "../../api";
import type { SettingsPageProps } from "../../registry/settingsPages";

const SCHEMES: { id: Scheme; label: string }[] = [
  { id: "default", label: "Default" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

const HOURS = Array.from({ length: 25 }, (_, hour) => hour);
const HOUR_FORMAT = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const hourLabel = (hour: number) => (hour === 24 ? "Midnight" : HOUR_FORMAT.format(new Date(2000, 0, 1, hour)));

function HourSelect({ label, anchor, value, hours, onChange }: { label: string; anchor: string; value: number; hours: number[]; onChange: (hour: number) => void }) {
  return (
    <Row label={label} anchor={anchor}>
      <PopUpButton
        aria-label={label}
        value={value}
        options={hours.map((hour) => ({ value: hour, label: hourLabel(hour) }))}
        onChange={onChange}
      />
    </Row>
  );
}

export function AppearancePage(props: SettingsPageProps) {
  const { s, set } = props;
  const timeline = s.timeline;
  return (
    <>
      <Group anchor="appearance.look" title="Look">
        <SchemePicker anchor="appearance.light-mode-scheme" label="Light mode scheme" schemes={SCHEMES} value={s.lightScheme} onChange={(lightScheme) => set({ lightScheme })} />
        <SchemePicker anchor="appearance.dark-mode-scheme" label="Dark mode scheme" schemes={SCHEMES} value={s.darkScheme} onChange={(darkScheme) => set({ darkScheme })} />
        <AccentRow anchor="appearance.accent" texts={{ accent: "Accent" }} description="Buttons, links, selection and focus. System follows macOS." hues={ACCENTS} value={s.accent} onChange={(accent) => set({ accent })} />
      </Group>
      <Group anchor="appearance.text" title="Text">
        <TextSizeRow
          anchor="appearance.text-size"
          description="All text in the window. ⌘= and ⌘- step through the sizes."
          value={s.textSize}
          onChange={(textSize) => set({ textSize })}
        />
      </Group>
      <Group anchor="appearance.day-timeline" title="Day timeline" description="The ruler above the day's events in the Daybook window. Each context sets its own work hours in Settings → Contexts.">
        <HourSelect anchor="appearance.starts-at" label="Starts at" value={timeline.firstHour} hours={HOURS.filter((hour) => hour < timeline.lastHour)} onChange={(firstHour) => set({ timeline: { ...timeline, firstHour } })} />
        <HourSelect anchor="appearance.ends-at" label="Ends at" value={timeline.lastHour} hours={HOURS.filter((hour) => hour > timeline.firstHour)} onChange={(lastHour) => set({ timeline: { ...timeline, lastHour } })} />
      </Group>
    </>
  );
}
