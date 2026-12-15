/** Settings → Shortcuts' groups for Burrow's `ShortcutsPage`, and what a change saves. Pure. */
import { acceptsGlobal, bindingOf, chordLabel, findTakenShortcut, menuShortcutGroups, SYSTEM_SHORTCUTS, type BindingOverrides, type MenuShortcut, type PageCommand, type ShortcutGroup, type ShortcutHolder, type ShortcutItem } from "@burrow/ui";
import type { Hotkeys, ShortcutOverview } from "../../api";
import { scopeTitle } from "../../commands";
import { settingsShortcut, STANDARD_MENU_SHORTCUTS, storedBinding } from "../../lib/shortcuts";

/** Keeps a global shortcut's row id (`Settings.hotkeys` key) apart from the commands' ids. */
const GLOBAL_PREFIX = "hotkeys.";

/** The `Settings.hotkeys` key of a global shortcut's row; null for any other row. */
export const globalAction = (id: string): string | null => (id.startsWith(GLOBAL_PREFIX) ? id.slice(GLOBAL_PREFIX.length) : null);

const storedShortcut = (hotkeys: Hotkeys, action: string) => (hotkeys as Record<string, string>)[action] ?? "";

/** The global shortcuts, which work in every app; Rust stores and registers them in Settings notation. A key macOS or
 *  the app menu has too is named under the row. */
export function globalGroup({ global, menu, registered }: ShortcutOverview, hotkeys: Hotkeys): ShortcutGroup {
  const taken = [...SYSTEM_SHORTCUTS, ...STANDARD_MENU_SHORTCUTS, ...menu.map((key) => ({ binding: key.key ?? "", label: key.label }))];
  return {
    id: "global",
    title: "In every app",
    description: `Global shortcuts. Click a shortcut and press the new keys; ⌫ clears it, Esc cancels.${registered ? "" : " The debug build registers none; they take effect in the installed app."}`,
    rows: global.map(({ action, title, help, defaultShortcut }) => {
      const binding = storedBinding(storedShortcut(hotkeys, action));
      const clash = findTakenShortcut(binding, taken);
      return {
        id: GLOBAL_PREFIX + action,
        title,
        description: clash ? `Also used by ${clash.label}.` : help,
        binding,
        defaultBinding: storedBinding(defaultShortcut),
        accepts: acceptsGlobal,
      };
    }),
  };
}

/** The app menu's keys, listed but fixed. */
export function menuGroups(menu: readonly MenuShortcut[]): ShortcutGroup[] {
  return menuShortcutGroups(menu, { oneGroup: { id: "menu", title: "In every Daybook window" } }).map((group) => ({
    ...group,
    description: "The app menu's keys; they can't be changed.",
    // One command can have two keys (⌘Q and ⌘W close the window), so the key joins the row's id.
    rows: group.rows.map((row) => ({ ...row, id: `${row.id}:${row.binding}`, fixed: true })),
  }));
}

/** The windows' own keys (`keybindings.json`) under the scope they work in: the commands of every window first,
 *  then each scope in the order it came. */
export function windowGroups(commands: readonly PageCommand[], overrides: BindingOverrides): ShortcutGroup[] {
  const scoped = [...new Set(commands.map((c) => c.scope))].filter((scope) => scope !== undefined);
  const scopes = commands.some((c) => c.scope === undefined) ? [undefined, ...scoped] : scoped;
  return scopes.map((scope) => ({
    id: `window:${scope ?? ""}`,
    title: scopeTitle(scope),
    rows: commands
      .filter((c) => c.scope === scope)
      .map((c) => ({ id: c.id, title: c.title, binding: bindingOf(c.id, overrides), defaultBinding: bindingOf(c.id, {}) })),
  }));
}

/** The other rows of `rows` that have `binding`. */
export function holdersIn(rows: readonly ShortcutItem[], item: ShortcutItem, binding: string): ShortcutHolder[] {
  const label = chordLabel(binding);
  return rows.filter((row) => row.id !== item.id && chordLabel(row.binding) === label).map(({ id, title }) => ({ id, title }));
}

/** The hotkeys with `action` on `binding` (null: none) and the rows in `takenFrom` without a shortcut. */
export function withHotkey(hotkeys: Hotkeys, action: string, binding: string | null, takenFrom: readonly string[]): Hotkeys {
  const cleared = takenFrom.map(globalAction).filter((other) => other !== null);
  return { ...hotkeys, ...Object.fromEntries(cleared.map((other) => [other, ""])), [action]: settingsShortcut(binding) };
}

/** The overrides with `id` on `binding` (null: none) and the commands in `takenFrom` without a key; the default key
 *  drops the override instead. */
export function withKeybinding(overrides: BindingOverrides, id: string, binding: string | null, takenFrom: readonly string[]): BindingOverrides {
  const { [id]: _previous, ...rest } = overrides;
  const own = chordLabel(binding) === chordLabel(bindingOf(id, {})) ? {} : { [id]: binding };
  return { ...rest, ...Object.fromEntries(takenFrom.map((holder) => [holder, null])), ...own };
}
