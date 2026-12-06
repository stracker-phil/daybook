/** The windows' own keys in Settings → Shortcuts (`keybindings.json`): rows grouped by where the key works, and
 *  the overrides a change saves. Pure. */
import { bindingHolders, bindingOf, type BindingOverrides, type PageCommand } from "@burrow/ui";
import type { GlobalShortcut, Hotkeys } from "../../api";
import { scopeTitle } from "../../commands";

export interface WindowShortcut {
  command: PageCommand;
  key: string | null;
  defaultKey: string | null;
  /** The key differs from the default, so the row offers Reset. */
  overridden: boolean;
}

export function windowShortcut(command: PageCommand, overrides: BindingOverrides): WindowShortcut {
  const key = bindingOf(command.id, overrides);
  const defaultKey = bindingOf(command.id, {});
  return { command, key, defaultKey, overridden: key !== defaultKey };
}

/** The rows under the scope they work in: the commands of every window first, then each scope in the order it came. */
export function windowShortcutGroups(commands: readonly PageCommand[], overrides: BindingOverrides): { title: string; rows: WindowShortcut[] }[] {
  const scoped = [...new Set(commands.map((c) => c.scope))].filter((scope) => scope !== undefined);
  const scopes = commands.some((c) => c.scope === undefined) ? [undefined, ...scoped] : scoped;
  return scopes.map((scope) => ({
    title: scopeTitle(scope),
    rows: commands.filter((c) => c.scope === scope).map((c) => windowShortcut(c, overrides)),
  }));
}

/** The overrides with `row` on `key`; its default key removes its override instead. */
export function assigned(overrides: BindingOverrides, row: WindowShortcut, key: string | null): BindingOverrides {
  const { [row.command.id]: _previous, ...rest } = overrides;
  return key === row.defaultKey ? rest : { ...rest, [row.command.id]: key };
}

/** `assigned`, with `holder` left without a key. */
export function reassigned(overrides: BindingOverrides, row: WindowShortcut, key: string, holder: PageCommand): BindingOverrides {
  return { ...assigned(overrides, row, key), [holder.id]: null };
}

/** What recording a key saves; `holder` names what loses the key, so the owner is asked first. */
export interface KeyChange<T> {
  next: T;
  holder?: string;
}

/** Recording `key` (null: removing it) on a window row; null when nothing changes. */
export function windowKeyChange(row: WindowShortcut, key: string | null, overrides: BindingOverrides): KeyChange<BindingOverrides> | null {
  if (key === row.key) return null;
  // The command that already has `key` where `row`'s command would use it.
  const holder = key ? bindingHolders(row.command.id, key, overrides)[0] : undefined;
  return holder && key ? { next: reassigned(overrides, row, key, holder), holder: holder.title } : { next: assigned(overrides, row, key) };
}

/** Recording `shortcut` ("" removes it) on a global shortcut; null when nothing changes. */
export function globalKeyChange(action: string, shortcut: string, global: GlobalShortcut[], hotkeys: Hotkeys): KeyChange<Hotkeys> | null {
  const stored = (name: string) => (hotkeys as Record<string, string>)[name] ?? "";
  if (shortcut === stored(action)) return null;
  const holder = shortcut ? global.find((other) => other.action !== action && stored(other.action) === shortcut) : undefined;
  const next = { ...hotkeys, [action]: shortcut };
  return holder ? { next: { ...next, [holder.action]: "" }, holder: holder.title } : { next };
}
