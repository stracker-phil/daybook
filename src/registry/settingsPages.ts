/** Settings pages by id (ADR 0046). Core and modules register their own pages; the Settings window hands them to
 *  Burrow's `SettingsWindow`, which lists and searches them. */
import { useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import type { SettingsRow } from "@burrow/ui";
import type { Settings } from "../api";

export type { SettingsRow };

export interface SettingsPageProps {
  s: Settings;
  /** Saves the patch quietly; a failure is toasted. */
  set: (patch: Partial<Settings>) => void;
  /** Saves the patch for a field's `onCommit`: resolves to Rust's message for a value it refuses, which the field
   *  shows under itself while keeping the typed text (ADR 0013). */
  commit: (patch: Partial<Settings>) => Promise<string | null>;
}

export interface SettingsPage {
  id: string;
  group: string;
  label: string;
  icon: LucideIcon;
  intro?: ReactNode;
  /** A page that keeps its own state (a module's settings file) ignores the props. */
  Body: ComponentType<SettingsPageProps>;
  /** Position inside its group; pages without one follow, by label. */
  order?: number;
  /** More words the search finds the page by. */
  keywords?: string[];
  /** Every row and group the page shows under an anchor; each one can also be opened as `settings:<id>`. */
  rows?: SettingsRow[];
}

/** Nav order of the known groups; any other group follows them, by name. */
const GROUP_ORDER = ["Setup", "Your Day", "Obsidian", "Tools", "System"];

const pages = new Map<string, SettingsPage>();
const listeners = new Set<() => void>();
/** The pages in nav order, sorted once per registration so readers get the same array until the next one. */
let sorted: readonly SettingsPage[] | null = null;

/** Adds a page, or replaces the one with the same id. */
export function registerSettingsPage(page: SettingsPage): void {
  pages.set(page.id, page);
  sorted = null;
  listeners.forEach((notify) => notify());
}

function groupRank(group: string): number {
  const index = GROUP_ORDER.indexOf(group);
  return index === -1 ? GROUP_ORDER.length : index;
}

function compare(a: SettingsPage, b: SettingsPage): number {
  const byGroup = groupRank(a.group) - groupRank(b.group) || a.group.localeCompare(b.group);
  if (byGroup !== 0) return byGroup;
  const rank = (p: SettingsPage) => p.order ?? Number.MAX_SAFE_INTEGER;
  const byOrder = rank(a) - rank(b);
  if (byOrder !== 0) return byOrder;
  return a.label.localeCompare(b.label);
}

/** Every page in nav order: by group, then `order`, then label. The same array until a page registers. */
export function settingsPages(): readonly SettingsPage[] {
  sorted ??= [...pages.values()].sort(compare);
  return sorted;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The pages in nav order, re-rendering the caller when a page registers, so a module may register after the
 *  window opened. */
export function useSettingsPages(): readonly SettingsPage[] {
  return useSyncExternalStore(subscribe, settingsPages);
}
