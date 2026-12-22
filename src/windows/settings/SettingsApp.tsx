import { useEffect } from "react";
import { installPageKeys, unlisten, useLook } from "@burrow/ui";
import { api } from "../../api";
import { SettingsWindow } from "../../components/settings/SettingsWindow";
import { installCommands } from "../../commands";
import { lookOf } from "../../lib/theme";
import { useContextColor } from "../../lib/useContextColor";
import { useStore } from "../../state/store";

/** Loads the settings, follows saves from the other windows and routes the keys. */
function useSettingsEvents() {
  useEffect(() => {
    const { loadSettings, applySettings, applyKeybindings } = useStore.getState();
    void loadSettings().then(() => installCommands("settings"));
    const subscriptions = [
      api.onSettingsChanged(applySettings),
      api.onKeybindingsChanged(applyKeybindings),
    ];
    const removePageKeys = installPageKeys();
    return () => {
      subscriptions.forEach(unlisten);
      removePageKeys();
    };
  }, []);
}

export function SettingsApp() {
  const settings = useStore((s) => s.settings);
  useLook(lookOf(settings));
  useContextColor();
  useSettingsEvents();
  return <SettingsWindow />;
}
