import type { KeyboardEvent } from "react";
import type { ActivitySuggestion } from "../../api";
import { cycle } from "./listKeys";
import { MAX_PROJECT_KEYS } from "./parts";

type Modifier = "meta" | "alt" | "metaAlt";

const STEPS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
const SIDE_STEPS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

const HELD: Record<Modifier, { meta: boolean; alt: boolean }> = {
  meta: { meta: true, alt: false },
  alt: { meta: false, alt: true },
  metaAlt: { meta: true, alt: true },
};

/** Only `modifier` is held (Shift aside), so other combinations stay free. */
const holdsOnly = (e: KeyboardEvent, modifier: Modifier) =>
  !e.ctrlKey && e.metaKey === HELD[modifier].meta && e.altKey === HELD[modifier].alt;

/** The digit of ⌘N (`meta`) or ⌥N (`alt`); else null. */
function digitWith(e: KeyboardEvent, modifier: Exclude<Modifier, "metaAlt">): number | null {
  if (!holdsOnly(e, modifier)) return null;
  const digit = /^Digit([0-9])$/.exec(e.code)?.[1];
  return digit === undefined ? null : Number(digit);
}

/** The step of ⌘←→ (`meta`) or ⌥⌘←→ (`metaAlt`); else null. With Shift they select text as usual. */
function sideStepWith(e: KeyboardEvent, modifier: Modifier): number | null {
  return holdsOnly(e, modifier) && !e.shiftKey ? (SIDE_STEPS[e.key] ?? null) : null;
}

/** The choice `step` places from `picked` in `choices`, wrapping; the first when `picked` isn't one. */
function stepped<T>(choices: T[], picked: T, step: number): T {
  const at = choices.indexOf(picked);
  return choices[at < 0 ? 0 : cycle(at, step, choices.length)];
}

interface ActivityKeys {
  items: ActivitySuggestion[];
  /** The highlighted suggestion, -1 for your own input. */
  current: number;
  /** The Daybook projects' names, in picker order. */
  projects: string[];
  project: string;
  /** The timer row's ids, "None" (`null`) first; empty without the row. */
  timers: (string | null)[];
  pickedTimer: string | null;
  highlight: (index: number) => void;
  pickProject: (name: string) => void;
  pickTimer: (id: string | null) => void;
  submit: (withoutTimer: boolean) => void;
}

/**
 * The note field's keys: ↑↓ suggestions, ⌘1–9, ⌘←→ and Tab the project, ⌥0–9 and ⌥⌘←→ the timer, ↵ submits, ⇧⌘↵ without a timer.
 * ⌘←→ moves the caret as usual while there is nothing to switch; ⌥←→ always jumps words.
 */
export function useActivityKeys({ items, current, projects, project, timers, pickedTimer, highlight, pickProject, pickTimer, submit }: ActivityKeys) {
  return (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const step = STEPS[e.key];
    const projectDigit = digitWith(e, "meta");
    const timerDigit = digitWith(e, "alt");
    const projectStep = sideStepWith(e, "meta");
    const timerStep = sideStepWith(e, "metaAlt");
    if (step) {
      e.preventDefault();
      // Your input sits before the suggestions as position -1, so the cycle runs over one more place.
      if (items.length > 0) highlight(cycle(current + 1, step, items.length + 1) - 1);
    } else if (projectDigit !== null) {
      e.preventDefault();
      if (projectDigit > 0 && projectDigit <= Math.min(MAX_PROJECT_KEYS, projects.length)) pickProject(projects[projectDigit - 1]);
    } else if (timerDigit !== null) {
      // ⌥N would type a character, so it never reaches the note.
      e.preventDefault();
      if (timerDigit < timers.length) pickTimer(timers[timerDigit]);
    } else if (projectStep && projects.length > 1) {
      e.preventDefault();
      pickProject(stepped(projects, project, projectStep));
    } else if (timerStep && timers.length > 1) {
      e.preventDefault();
      pickTimer(stepped(timers, pickedTimer, timerStep));
    } else if (e.key === "Tab") {
      // Tab never leaves the overlay.
      e.preventDefault();
      if (projects.length > 1) pickProject(stepped(projects, project, e.shiftKey ? -1 : 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!e.repeat) submit(e.shiftKey && e.metaKey);
    }
  };
}
