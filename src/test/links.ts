import type { LinkEdit, LinkItem, QuickAccess, QuickLink } from "../api/types";

/** A stored link; without a patch it always shows, with no rules. */
export const quickLink = (patch: Partial<QuickLink> = {}): QuickLink => ({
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
  ...patch,
});

/** A row of the links overlay at `index` in Settings order; its target is `https://example.com/<title>`. */
export function linkItem(title: string, index: number, patch: Partial<QuickLink> = {}): LinkItem {
  const link = quickLink({ title, target: `https://example.com/${title.toLowerCase().replace(/\s+/g, "-")}`, ...patch });
  return { title, target: link.target, command: `link:${title}`, index, link };
}

export const quickAccess = (now: LinkItem[], more: LinkItem[] = [], patch: Partial<QuickAccess> = {}): QuickAccess => ({
  now,
  more,
  context: null,
  project: null,
  ...patch,
});

export const linkEdit = (view: QuickAccess, index: number | null): LinkEdit => ({ view, index });
