/** Global shortcuts in Settings notation (`shift+cmd+k`): to and from Burrow's stored form (`Mod+Shift+K`), and
 *  the standard menu keys a global shortcut would take. */
import { formatBinding, parseBinding, type TakenShortcut } from "@burrow/ui";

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

/** The standard menus' keys every app uses, beside the ones macOS holds system-wide (Burrow's `SYSTEM_SHORTCUTS`). */
export const STANDARD_MENU_SHORTCUTS: readonly TakenShortcut[] = [
  { binding: "Mod+Q", label: "Quit" },
  { binding: "Mod+W", label: "Close Window" },
  { binding: "Mod+H", label: "Hide" },
  { binding: "Mod+Alt+H", label: "Hide Others" },
  { binding: "Mod+M", label: "Minimize" },
  { binding: "Mod+,", label: "Settings" },
  { binding: "Mod+Z", label: "Undo" },
  { binding: "Mod+Shift+Z", label: "Redo" },
  { binding: "Mod+X", label: "Cut" },
  { binding: "Mod+C", label: "Copy" },
  { binding: "Mod+V", label: "Paste" },
  { binding: "Mod+A", label: "Select All" },
  { binding: "Mod+Ctrl+F", label: "Enter Full Screen" },
];
