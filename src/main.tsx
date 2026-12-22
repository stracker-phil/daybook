import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { WindowRoot } from "@burrow/ui";
import { applyInitialLook } from "./lib/theme";
import { logError, openLogFolder } from "./lib/windowErrors";
import { installUsage } from "./lib/usage";
import { installModules } from "./modules";
import { reportUncaught } from "./state/requests";
import { useStore } from "./state/store";
import { installStageHooks } from "./stage/hooks";

installModules("main");
installUsage();
applyInitialLook();
void installStageHooks("hub");

// Lets scripts/dev/js.sh drive the debug build; release builds don't hand the whole store to the page.
if (import.meta.env.VITE_DEV_HOOKS === "1") window.daybook = useStore;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <WindowRoot onError={reportUncaught} onCrash={logError} onOpenLog={openLogFolder}>
      <App />
    </WindowRoot>
  </React.StrictMode>,
);
