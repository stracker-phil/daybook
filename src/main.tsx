import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { MenuHost } from "./components/menu";
import { TooltipHost } from "./components/TooltipHost";
import { installNativeMenuGuard } from "./lib/nativeMenu";
import { applyInitialLook } from "./lib/theme";
import { installModules } from "./modules";
import { useStore } from "./state/store";
import { installStageHooks } from "./stage/hooks";

installModules("main");
applyInitialLook();
void installStageHooks("hub");
installNativeMenuGuard();

// Lets scripts/dev/js.sh drive the debug build; release builds don't hand the whole store to the page.
if (import.meta.env.VITE_DEV_HOOKS === "1") window.daybook = useStore;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
      <TooltipHost />
      <MenuHost />
    </ErrorBoundary>
  </React.StrictMode>,
);
