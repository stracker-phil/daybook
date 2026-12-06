// Re-exports the IPC types generated from Rust (`bun run types`), writes the few ts-rs can't, and holds
// frontend-only values.
import type { DiagnosticRow, MenuShortcut, StatusTone } from "@burrow/ui";
import type { GlobalShortcut, TextSize, UiState } from "./types.gen";

export type * from "./types.gen";

// Rust types that hold Burrow's, written by hand: ts-rs would export Burrow's types next to the repo root.

/** A Settings → Diagnostics row as Rust sends it (`burrow_core::status::StatusRow`); the page turns its command
 *  into the row's action. */
export type StatusRow = Omit<DiagnosticRow, "action" | "anchor" | "tone"> & { tone: StatusTone; command?: string; commandLabel?: string };

/** `burrow_core::status::StatusGroup`. */
export interface StatusGroup {
  title: string;
  rows: StatusRow[];
}

/** Rust's `diagnostics::groups::Diagnostics`. */
export interface Diagnostics {
  groups: StatusGroup[];
}

/** Rust's `shortcuts::overview::ShortcutOverview`. */
export interface ShortcutOverview {
  registered: boolean;
  global: GlobalShortcut[];
  menu: MenuShortcut[];
}

/** The text size steps, smallest first, with their pixel sizes: `ui` for the chrome (it also scales rem), `data` for
 *  times, durations and titles. */
export const TEXT_SIZES: readonly { size: TextSize; ui: number; data: number }[] = [
  { size: "small", ui: 12, data: 11 },
  { size: "medium", ui: 13, data: 12 },
  { size: "large", ui: 15, data: 14 },
];

/** Rust's `TextSize::default()`. */
export const DEFAULT_TEXT_SIZE: TextSize = "medium";

/** Accent hues, defined by every palette. Rust's `ACCENTS` is the source of truth; keep these equal. */
export const ACCENTS = ["orange", "gold", "red", "magenta", "purple", "indigo", "blue", "teal", "graphite"] as const;

/** The app accent that follows the macOS accent color (Rust's `SYSTEM_ACCENT`). */
export const SYSTEM_ACCENT = "system";

/** Shortcut overrides by command id; `null` unbinds. Rust: the `Keybindings` alias (a map, so ts-rs can't export it). */
export type Keybindings = Record<string, string | null>;

/** Until Rust's state loads. */
export const EMPTY_UI_STATE: UiState = { sidebarHidden: false, inspectorHidden: false, hidePastEvents: false, collapsedTodoGroups: [], inspectorTab: "todos" };
