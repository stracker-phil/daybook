import { useCallback, useEffect, useState } from "react";
import { installPageKeys, unlisten } from "@burrow/ui";
import { api } from "../../api";
import { SettingsWindow, type SettingsRequest } from "../../components/settings/SettingsWindow";
import { installCommands } from "../../commands";
import { useSettingsLook } from "../../lib/theme";
import { useContextColor } from "../../lib/useContextColor";
import { useStore } from "../../state/store";

/** The page Rust opened the window at (`?page=`); later pages arrive as `open_settings`. */
function initialRequest(): SettingsRequest {
  return { id: new URLSearchParams(window.location.search).get("page") ?? undefined };
}

/** Loads the settings, follows saves from the other windows and the pages Rust asks for, and routes the keys. */
function useSettingsEvents(open: (id: string) => void) {
  useEffect(() => {
    const { loadSettings, applySettings, applyKeybindings } = useStore.getState();
    void loadSettings().then(() => installCommands("settings"));
    const subscriptions = [
      api.onOpenSettings(open),
      api.onSettingsChanged(applySettings),
      api.onKeybindingsChanged(applyKeybindings),
    ];
    const removePageKeys = installPageKeys();
    return () => {
      subscriptions.forEach(unlisten);
      removePageKeys();
    };
  }, [open]);
}

export function SettingsApp() {
  const [request, setRequest] = useState(initialRequest);
  const open = useCallback((id: string) => setRequest({ id }), []);
  const settings = useStore((s) => s.settings);
  useSettingsLook(settings);
  useContextColor();
  useSettingsEvents(open);
  return <SettingsWindow request={request} onOpen={open} />;
}
