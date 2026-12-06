/** Global shortcuts in Settings notation (`shift+cmd+k`): to and from Burrow's stored form (`Mod+Shift+K`), the
 *  keys a global shortcut takes, and the ones macOS keeps. */
import { chordLabel, formatBinding, parseBinding, type Chord } from "@burrow/ui";

const SETTINGS_MODIFIERS = [
  ["ctrl", "ctrl"],
  ["alt", "alt"],
  ["shift", "shift"],
  ["mod", "cmd"],
] as const;

/** `shift+cmd+k` → `Mod+Shift+K`; null for none or a shortcut that names no key. */
export function storedBinding(shortcut: string): string | null {
  const chord = shortcut ? parseBinding(shortcut) : null;
  return chord ? formatBinding(chord) : null;
}

/** `Mod+Shift+K` → `shift+cmd+k`, the notation Rust registers; `""` for none. */
export function settingsShortcut(binding: string | null): string {
  const chord = binding ? parseBinding(binding) : null;
  if (!chord) return "";
  const modifiers = SETTINGS_MODIFIERS.filter(([modifier]) => chord[modifier]).map(([, name]) => name);
  return [...modifiers, chord.key.toLowerCase()].join("+");
}

const NAMED_KEYS = new Set(["Space", "Enter", "Backspace", "Delete", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const PUNCTUATION = ",./\\;'[]-=`";
const isFunctionKey = (key: string) => /^F\d{1,2}$/.test(key);

/** Whether a global shortcut may be `chord`: a letter, digit, punctuation, named or function key, with ⌘, ⌃ or ⌥
 *  unless it is a function key (a plain letter would fire while typing). */
export function acceptsGlobal({ key, mod, ctrl, alt }: Chord): boolean {
  const known = /^[A-Z0-9]$/.test(key) || (key.length === 1 && PUNCTUATION.includes(key)) || NAMED_KEYS.has(key) || isFunctionKey(key);
  return known && (mod || ctrl || alt || isFunctionKey(key));
}

export interface TakenShortcut {
  shortcut: string;
  label: string;
}

/** Shortcuts macOS owns system-wide, or that every app's standard menus use. */
export const SYSTEM_SHORTCUTS: TakenShortcut[] = [
  { shortcut: "cmd+space", label: "Spotlight" },
  { shortcut: "alt+cmd+space", label: "Finder Search" },
  { shortcut: "ctrl+space", label: "Input Sources" },
  { shortcut: "ctrl+cmd+space", label: "Emoji & Symbols" },
  { shortcut: "cmd+tab", label: "App Switcher" },
  { shortcut: "cmd+`", label: "Next Window" },
  { shortcut: "alt+cmd+escape", label: "Force Quit" },
  { shortcut: "ctrl+cmd+q", label: "Lock Screen" },
  { shortcut: "shift+cmd+3", label: "Screenshot" },
  { shortcut: "shift+cmd+4", label: "Screenshot of Selection" },
  { shortcut: "shift+cmd+5", label: "Screenshot Tool" },
  { shortcut: "cmd+q", label: "Quit" },
  { shortcut: "cmd+w", label: "Close Window" },
  { shortcut: "cmd+h", label: "Hide" },
  { shortcut: "alt+cmd+h", label: "Hide Others" },
  { shortcut: "cmd+m", label: "Minimize" },
  { shortcut: "cmd+,", label: "Settings" },
  { shortcut: "cmd+z", label: "Undo" },
  { shortcut: "shift+cmd+z", label: "Redo" },
  { shortcut: "cmd+x", label: "Cut" },
  { shortcut: "cmd+c", label: "Copy" },
  { shortcut: "cmd+v", label: "Paste" },
  { shortcut: "cmd+a", label: "Select All" },
  { shortcut: "ctrl+cmd+f", label: "Enter Full Screen" },
];

/** What already holds `shortcut`, in any spelling (`shift+cmd+k`, `Mod+Shift+K`). */
export function findShortcutConflict(shortcut: string | null | undefined, taken: readonly TakenShortcut[]): TakenShortcut | undefined {
  const wanted = chordLabel(shortcut);
  return wanted ? taken.find((entry) => chordLabel(entry.shortcut) === wanted) : undefined;
}
