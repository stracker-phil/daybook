import React from "react";
import ReactDOM from "react-dom/client";
import { WindowRoot } from "@burrow/ui";
import { applyInitialLook } from "../../lib/theme";
import { logError, openLogFolder } from "../../lib/windowErrors";
import { installUsage } from "../../lib/usage";
import { installModules } from "../../modules";
import { reportUncaught } from "../../state/requests";
import { useStore } from "../../state/store";
import "../../styles";
import { SettingsApp } from "./SettingsApp";
import { installStageHooks } from "../../stage/hooks";

installModules("settings");
installUsage();
applyInitialLook();
void installStageHooks("settings");

if (import.meta.env.VITE_DEV_HOOKS === "1") window.daybook = useStore;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <WindowRoot onError={reportUncaught} onCrash={logError} onOpenLog={openLogFolder}>
      <SettingsApp />
    </WindowRoot>
  </React.StrictMode>,
);
