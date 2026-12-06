import { bindingHolders, ShortcutsPage as BurrowShortcutsPage, usePageCommands, type ShortcutItem } from "@burrow/ui";
import { api } from "../../api";
import { useApiResult } from "../../lib/useApiResult";
import type { SettingsPageProps } from "../../registry/settingsPages";
import { useStore } from "../../state/store";
import { globalAction, globalGroup, holdersIn, menuGroups, windowGroups, withHotkey, withKeybinding } from "./shortcutRows";

/** Global shortcuts and the menu's keys would take the keys being recorded. */
const pauseShortcuts = (recording: boolean) => void api.shortcutsPause(recording).catch(() => {});

/** Settings → Shortcuts on Burrow's page: the global shortcuts (`Settings.hotkeys`), the app menu's fixed keys and
 *  the windows' own keys (`keybindings.json`). */
export function ShortcutsPage({ s, set }: SettingsPageProps) {
  const overview = useApiResult("shortcuts", api.shortcutOverview).data;
  const overrides = useStore((state) => state.keybindings);
  const saveKeybindings = useStore((state) => state.saveKeybindings);
  const commands = usePageCommands();
  const hotkeys = overview ? globalGroup(overview, s.hotkeys) : null;
  const groups = [...(overview && hotkeys ? [hotkeys, ...menuGroups(overview.menu)] : []), ...windowGroups(commands, overrides)];

  const holders = (item: ShortcutItem, binding: string) =>
    globalAction(item.id) !== null ? holdersIn(hotkeys?.rows ?? [], item, binding) : bindingHolders(item.id, binding, overrides);
  const change = (item: ShortcutItem, binding: string | null, takenFrom: string[]) => {
    const action = globalAction(item.id);
    if (action !== null) set({ hotkeys: withHotkey(s.hotkeys, action, binding, takenFrom) });
    else void saveKeybindings(withKeybinding(overrides, item.id, binding, takenFrom));
  };
  return <BurrowShortcutsPage groups={groups} holders={holders} onChange={change} onRecordingChange={pauseShortcuts} />;
}
