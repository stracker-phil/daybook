import { LaunchAtLoginRow } from "@burrow/ui";
import { useState } from "react";
import { api } from "../../api";
import { useApiResult } from "../../lib/useApiResult";
import { useStore } from "../../state/store";

/** Burrow's row, showing whether the LaunchAgent is installed (not the stored setting) and switching it. */
export function LaunchAtLoginSwitch() {
  const { data: installed } = useApiResult("autostart-status", api.autostartStatus);
  const [changed, setChanged] = useState<boolean | null>(null);
  const change = async (enabled: boolean) => {
    const now = await useStore.getState().setLaunchAtLogin(enabled);
    if (now !== null) setChanged(now);
  };
  return <LaunchAtLoginRow appName="Daybook" checked={changed ?? installed ?? false} onChange={(enabled) => void change(enabled)} />;
}
