/** When a quick access link shows, as Settings → Links and the links overlay say and edit it. */
import type { EventWindow, QuickLink } from "../api";

export const EVENT_WINDOWS: { value: EventWindow; label: string }[] = [
  { value: "until_end", label: "Until the meeting ends" },
  { value: "during", label: "During the meeting" },
  { value: "before", label: "Before and during it" },
];

const DAY_NAMES = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

const mondayFirst = (day: number) => (day + 6) % 7;

/** An empty pick means the rule is unset. */
export const orNull = <T>(list: T[]) => (list.length > 0 ? list : null);

/** Minutes after midnight as `HH:MM`. */
export const clockTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function minutesOf(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export const hasRules = (link: QuickLink) => !!(link.contexts || link.projects || link.days || link.time || link.event);

/** `Work | Oscorp | Mo, Fr | 09:00–12:00 | 🗓️ Weekly`; empty without a rule. */
export function ruleSummary(link: QuickLink, contexts: { id: string; title: string }[]): string {
  return [
    contexts.filter((context) => link.contexts?.includes(context.id)).map((context) => context.title).join(", "),
    (link.projects ?? []).join(", "),
    [...(link.days ?? [])].sort((a, b) => mondayFirst(a) - mondayFirst(b)).map((day) => DAY_NAMES[day]).join(", "),
    link.time ? `${clockTime(link.time.from)}–${clockTime(link.time.to)}` : "",
    link.event ? `🗓️ ${link.event}` : "",
  ]
    .filter(Boolean)
    .join(" | ");
}
