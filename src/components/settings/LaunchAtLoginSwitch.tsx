import { LaunchAtLoginRow, useApiResult } from "@burrow/ui";
import { api } from "../../api";
import { useStore } from "../../state/store";

/** Burrow's row, showing whether the LaunchAgent is installed (not the stored setting) and switching it. */
export function LaunchAtLoginSwitch() {
  const { data: installed } = useApiResult("autostart-status", api.autostartStatus);
  return <LaunchAtLoginRow appName="Daybook" checked={installed ?? undefined} onChange={(enabled) => useStore.getState().setLaunchAtLogin(enabled)} />;
}
