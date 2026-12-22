import { getPageScope, isTextInput, overlayTakesKeys, recorded, registerPageCommands, registerPageScope, setBindingOverrides, settingsWindowCommands, textSizeCommands, type PageCommand } from "@burrow/ui";
import { DEFAULT_TEXT_SIZE, TEXT_SIZES, type TextSize } from "../api";
import { runBusCommand } from "../state/requests";
import { useStore } from "../state/store";
import { setShortcutsOpen, shortcutsOpen } from "./shortcutsSheet";

export { useShortcutsOpen, setShortcutsOpen } from "./shortcutsSheet";

/** The window this page runs in: the Daybook window (`main`), Settings or the quick-notes editor. */
export type WindowName = "main" | "settings" | "quicknotes";

let currentWindow: WindowName = "main";

/** Registers the core scopes; safe to call again (tests and re-installs do). */
export function registerCoreScopes() {
  // Settings lists the Daybook window's keys without running them.
  registerPageScope({ id: "hub", label: "In the Daybook window", isActive: () => currentWindow === "main" });
  registerPageScope({ id: "quickNotes", label: "In the quick notes editor", isActive: () => currentWindow === "quicknotes" });
  registerPageScope({ id: "settings", label: "In the Settings window", isActive: () => currentWindow === "settings" });
}

/** The heading of the commands without a scope. */
export const EVERY_WINDOW = "In every window";

/** Where a command's key works, as Settings and the `?` sheet head its group. */
export const scopeTitle = (scope: string | undefined): string => (scope === undefined ? EVERY_WINDOW : (getPageScope(scope)?.label ?? scope));

/** ⌘0 opens Daybook (the app menu), so the reset has no key. */
const TEXT_SIZE_COMMANDS = textSizeCommands<TextSize>({
  current: () => useStore.getState().settings?.textSize ?? null,
  save: (textSize) => void useStore.getState().saveSettings({ textSize }, { quiet: true }),
  reset: DEFAULT_TEXT_SIZE,
  sizes: TEXT_SIZES.map(({ size }) => ({ id: size })),
}).map((command) => (command.id === "zoom.reset" ? { ...command, defaultBinding: undefined } : command));

/** `?` opens the overview of the scopes active now, not over another sheet; pressed again it closes it. */
function toggleShortcuts() {
  if (shortcutsOpen()) setShortcutsOpen(false);
  else if (!overlayTakesKeys()) setShortcutsOpen(true);
}

const closeWindow = () => runBusCommand("window:close", "Could not close the window");

const notTyping = () => !isTextInput(document.activeElement);

/** ⌘F and Escape in Settings. Escape's scope lies inside the unscoped `window.close`, so it takes the key and the
 *  window closes once; `exclusiveWith` lets the two share it on the Shortcuts page. */
const SETTINGS_COMMANDS = settingsWindowCommands({ close: closeWindow, scope: "settings" }).map((command) =>
  command.id === "settings.close" ? { ...command, exclusiveWith: ["window.close"] } : command,
);

let quickNoteLoaded = false;

/** The quick-notes editor reports whether a note is open, which `quickNotes.present` needs. */
export function setQuickNoteLoaded(loaded: boolean) {
  quickNoteLoaded = loaded;
}

const presentQuickNote = () => runBusCommand("notes:present", "Could not present the note");

/** The day before or after the shown one that has a note; nothing at either end. */
function stepDay(direction: "previousDay" | "nextDay") {
  const { hub, showDay } = useStore.getState();
  const day = hub?.[direction];
  if (day) showDay(day);
}

/** The windows' own keys; Settings, the palette and ⌘W are Rust commands with app menu keys. */
const APP_COMMANDS: PageCommand[] = [
  { id: "shortcuts.show", title: "Keyboard shortcuts", scope: "hub", defaultBinding: "Shift+?", aboveOverlays: true, run: toggleShortcuts },
  { id: "sidebar.toggle", title: "Toggle sidebar", scope: "hub", defaultBinding: "Mod+Ctrl+S", run: () => useStore.getState().toggleSidebar() },
  { id: "day.previous", title: "Previous day with a note", scope: "hub", defaultBinding: "P", when: notTyping, run: () => stepDay("previousDay") },
  { id: "day.next", title: "Next day with a note", scope: "hub", defaultBinding: "N", when: notTyping, run: () => stepDay("nextDay") },
  { id: "day.today", title: "Back to today", scope: "hub", defaultBinding: "O", when: notTyping, run: () => useStore.getState().showDay(null) },
  { id: "inspector.toggle", title: "Toggle inspector", scope: "hub", defaultBinding: "Mod+Ctrl+I", run: () => useStore.getState().toggleInspector() },
  { id: "quickNotes.present", title: "Present quick note", scope: "quickNotes", defaultBinding: "Mod+Alt+P", when: () => quickNoteLoaded, run: presentQuickNote },
  { id: "window.close", title: "Close window", defaultBinding: "Escape", when: notTyping, run: closeWindow },
  ...SETTINGS_COMMANDS,
  ...TEXT_SIZE_COMMANDS,
];

/** Every window registers every command, so Settings can list them; a scope keeps a key to its window. Safe to call again. */
export function installCommands(windowName: WindowName = currentWindow) {
  currentWindow = windowName;
  registerCoreScopes();
  registerPageCommands(APP_COMMANDS.map(recorded));
  setBindingOverrides(useStore.getState().keybindings);
}
