import { useCallback, useEffect, useState } from "react";
import { installPageKeys, Toasts, trackWindowFocus, useRecordedOverlays, useWindowErrors } from "@burrow/ui";
import { api } from "../../api";
import { SettingsWindow, type SettingsRequest } from "../../components/settings/SettingsWindow";
import { toastUnexpected } from "../../lib/toast";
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
    const unlisten = [
      api.onOpenSettings(open),
      api.onSettingsChanged(applySettings),
      api.onKeybindingsChanged(applyKeybindings),
    ];
    const removePageKeys = installPageKeys();
    return () => {
      unlisten.forEach((p) => void p.then((fn) => fn()).catch(() => {}));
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
  useRecordedOverlays();
  useWindowErrors(toastUnexpected);
  useEffect(trackWindowFocus, []);

  return (
    <>
      <SettingsWindow request={request} onOpen={open} />
      <Toasts />
    </>
  );
}
