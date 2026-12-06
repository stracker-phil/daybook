import React from "react";
import ReactDOM from "react-dom/client";
import { installNativeMenuGuard, MenuHost, TooltipHost } from "@burrow/ui";
import { ErrorBoundary, LogWindowErrors } from "../../components/ErrorBoundary";
import { applyInitialLook } from "../../lib/theme";
import "../../styles";
import "./panel.css";
import "./search/search.css";
import { PanelApp } from "./PanelApp";
import { installStageHooks } from "../../stage/hooks";

installNativeMenuGuard();
applyInitialLook();
void installStageHooks("panel");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <PanelApp />
      <TooltipHost />
      <MenuHost />
    </ErrorBoundary>
    {/* This window has no toasts: its errors go to the log, also after a crash. */}
    <LogWindowErrors source="Overlay" />
  </React.StrictMode>,
);
