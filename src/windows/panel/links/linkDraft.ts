/** The link form's values, and the link they make. Pure. */
import type { EventWindow, QuickAccess, QuickLink } from "../../../api";
import { clockTime, hasRules, minutesOf, orNull } from "../../../lib/linkRules";

export type Show = "always" | "when" | "more";

export interface LinkDraft {
  title: string;
  target: string;
  show: Show;
  contexts: string[];
  projects: string[];
  days: number[];
  timed: boolean;
  from: string;
  to: string;
  event: string;
  eventWindow: EventWindow;
  leadMinutes: string;
}

/** What a new link starts with from what was typed. */
export interface LinkSeed {
  title?: string;
  target?: string;
}

const NEW_LINK: QuickLink = {
  title: "",
  target: "",
  contexts: null,
  projects: null,
  days: null,
  time: null,
  event: null,
  eventWindow: "until_end",
  leadMinutes: 15,
  pinned: true,
};

const WEEK = 7;

export function draftOf(link: QuickLink): LinkDraft {
  return {
    title: link.title,
    target: link.target,
    show: hasRules(link) ? "when" : link.pinned ? "always" : "more",
    contexts: link.contexts ?? [],
    projects: link.projects ?? [],
    days: link.days ?? [],
    timed: !!link.time,
    from: clockTime(link.time?.from ?? 9 * 60),
    to: clockTime(link.time?.to ?? 17 * 60),
    event: link.event ?? "",
    eventWindow: link.eventWindow,
    leadMinutes: String(link.leadMinutes),
  };
}

export const newDraft = (seed: LinkSeed): LinkDraft => draftOf({ ...NEW_LINK, ...seed });

const timeOf = (draft: LinkDraft) => {
  const from = minutesOf(draft.from);
  const to = minutesOf(draft.to);
  return from !== null && to !== null && from < to ? { from, to } : null;
};

/** The link to save, `original` giving what the form doesn't show. */
export function linkOf(draft: LinkDraft, original: QuickLink = NEW_LINK): QuickLink {
  const link = { ...NEW_LINK, title: draft.title.trim(), target: draft.target.trim() };
  if (draft.show !== "when") return { ...link, pinned: draft.show === "always" };
  const lead = Number(draft.leadMinutes);
  return {
    ...link,
    contexts: orNull(draft.contexts),
    projects: orNull(draft.projects),
    days: draft.days.length < WEEK ? orNull([...draft.days].sort((a, b) => a - b)) : null,
    time: draft.timed ? timeOf(draft) : null,
    event: draft.event.trim() || null,
    eventWindow: draft.eventWindow,
    leadMinutes: lead > 0 ? lead : NEW_LINK.leadMinutes,
    pinned: original.pinned,
  };
}

/** Why the draft can't be saved; `null` when it can. */
export function draftProblem(draft: LinkDraft): string | null {
  if (!draft.target.trim()) return "Enter a URL or a vault path";
  if (draft.show !== "when") return null;
  if (draft.timed && !timeOf(draft)) return "The time has to end after it starts";
  return hasRules(linkOf(draft)) ? null : "Pick at least one rule";
}

/** When… for the first time starts with the current context and project. */
export function showing(draft: LinkDraft, show: Show, current: Pick<QuickAccess, "context" | "project">, projects: string[]): LinkDraft {
  const next = { ...draft, show };
  if (show !== "when" || hasRules(linkOf(next))) return next;
  const project = projects.find((name) => name.toLowerCase() === current.project?.toLowerCase());
  return { ...next, contexts: current.context ? [current.context] : [], projects: project ? [project] : [] };
}

/** `list` with `item` added, or removed when it is in it. */
export const toggled = <T>(list: T[], item: T): T[] => (list.includes(item) ? list.filter((other) => other !== item) : [...list, item]);
