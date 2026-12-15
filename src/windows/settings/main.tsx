import React from "react";
import ReactDOM from "react-dom/client";
import { ConfirmHost, installNativeMenuGuard, MenuHost, TooltipHost } from "@burrow/ui";
import { ErrorBoundary } from "../../components/ErrorBoundary";
import { applyInitialLook } from "../../lib/theme";
import { installUsage } from "../../lib/usage";
import { installModules } from "../../modules";
import { useStore } from "../../state/store";
import "../../styles";
import { SettingsApp } from "./SettingsApp";
import { installStageHooks } from "../../stage/hooks";

installModules("settings");
installUsage();
applyInitialLook();
void installStageHooks("settings");
installNativeMenuGuard();

if (import.meta.env.VITE_DEV_HOOKS === "1") window.daybook = useStore;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <SettingsApp />
      <TooltipHost />
      <MenuHost />
      <ConfirmHost />
    </ErrorBoundary>
  </React.StrictMode>,
);
