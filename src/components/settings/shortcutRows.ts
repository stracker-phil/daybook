/** The windows' own keys in Settings → Shortcuts (`keybindings.json`): rows grouped by where the key works, and
 *  the overrides a change saves. Pure. */
import type { GlobalShortcut, Hotkeys } from "../../api";
import { allCommands, bindingFor, scopeLabel, scopesOverlap, specificity, type Command, type Overrides } from "../../commands";

export interface WindowShortcut {
  command: Command;
  key: string | null;
  defaultKey: string | null;
  /** The key differs from the default, so the row offers Reset. */
  overridden: boolean;
}

export function windowShortcut(command: Command, overrides: Overrides): WindowShortcut {
  const key = bindingFor(command.id, overrides);
  const defaultKey = command.defaultBinding ?? null;
  return { command, key, defaultKey, overridden: key !== defaultKey };
}

/** The rows under the scope they work in, the widest scope first. */
export function windowShortcutGroups(commands: Command[], overrides: Overrides): { title: string; rows: WindowShortcut[] }[] {
  const scopes = [...new Set(commands.map((c) => c.scope))].sort((a, b) => specificity(a) - specificity(b));
  return scopes.map((scope) => ({
    title: scopeLabel(scope),
    rows: commands.filter((c) => c.scope === scope).map((c) => windowShortcut(c, overrides)),
  }));
}

/** The command that already has `key` where `row`'s command would use it. */
function windowKeyHolder(row: WindowShortcut, key: string, overrides: Overrides): Command | undefined {
  return allCommands().find((other) => other.id !== row.command.id && bindingFor(other.id, overrides) === key && scopesOverlap(other.scope, row.command.scope));
}

/** The overrides with `row` on `key`; its default key removes its override instead. */
export function assigned(overrides: Overrides, row: WindowShortcut, key: string | null): Overrides {
  const { [row.command.id]: _previous, ...rest } = overrides;
  return key === row.defaultKey ? rest : { ...rest, [row.command.id]: key };
}

/** `assigned`, with `holder` left without a key. */
export function reassigned(overrides: Overrides, row: WindowShortcut, key: string, holder: Command): Overrides {
  return { ...assigned(overrides, row, key), [holder.id]: null };
}

/** What recording a key saves; `holder` names what loses the key, so the owner is asked first. */
export interface KeyChange<T> {
  next: T;
  holder?: string;
}

/** Recording `key` (null: removing it) on a window row; null when nothing changes. */
export function windowKeyChange(row: WindowShortcut, key: string | null, overrides: Overrides): KeyChange<Overrides> | null {
  if (key === row.key) return null;
  const holder = key ? windowKeyHolder(row, key, overrides) : undefined;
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
