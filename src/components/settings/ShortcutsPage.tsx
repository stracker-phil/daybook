import { bindingHolders, commandShortcutGroups, ShortcutsPage as BurrowShortcutsPage, useApiResult, usePageCommands, type ShortcutEdit, type ShortcutItem } from "@burrow/ui";
import { api } from "../../api";
import type { SettingsPageProps } from "../../registry/settingsPages";
import { useStore } from "../../state/store";
import { globalAction, globalGroup, holdersIn, menuGroups, withHotkey } from "./shortcutRows";

/** Global shortcuts and the menu's keys would take the keys being recorded. */
const pauseShortcuts = (recording: boolean) => void api.shortcutsPause(recording).catch(() => {});

/** Settings → Shortcuts on Burrow's page: the global shortcuts (`Settings.hotkeys`), the app menu's fixed keys and
 *  the windows' own keys (`keybindings.json`). */
export function ShortcutsPage({ s, set }: SettingsPageProps) {
  // Saving keys registers them before the answer, so the overview read after it knows which were refused.
  const overview = useApiResult(`shortcuts:${JSON.stringify(s.hotkeys)}`, api.shortcutOverview, { keepData: true }).data;
  const overrides = useStore((state) => state.keybindings);
  const editKeybinding = useStore((state) => state.editKeybinding);
  const commands = usePageCommands();
  const hotkeys = overview ? globalGroup(overview, s.hotkeys) : null;
  const groups = [...(overview && hotkeys ? [hotkeys, ...menuGroups(overview.menu)] : []), ...commandShortcutGroups(commands, overrides)];

  const holders = (item: ShortcutItem, binding: string) =>
    globalAction(item.id) !== null ? holdersIn(hotkeys?.rows ?? [], item, binding) : bindingHolders(item.id, binding, overrides);
  const change = (edit: ShortcutEdit, item: ShortcutItem) => {
    const action = globalAction(item.id);
    if (action === null) {
      void editKeybinding(edit);
    } else if (edit.action === "clear") {
      set({ hotkeys: withHotkey(s.hotkeys, action, null, []) });
    } else {
      const binding = edit.action === "set" ? edit.binding : item.defaultBinding;
      set({ hotkeys: withHotkey(s.hotkeys, action, binding, edit.takenFrom) });
    }
  };
  return <BurrowShortcutsPage groups={groups} holders={holders} onChange={change} onRecordingChange={pauseShortcuts} />;
}
