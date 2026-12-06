import React from "react";
import ReactDOM from "react-dom/client";
import { installCommands } from "../../commands";
import { TooltipHost } from "@burrow/ui";
import { ErrorBoundary, LogWindowErrors } from "../../components/ErrorBoundary";
import { MenuHost } from "../../components/menu";
import { installNativeMenuGuard } from "../../lib/nativeMenu";
import { applyInitialLook } from "../../lib/theme";
import "../../styles";
import "./quicknotes.css";
import { QuickNotesApp } from "./QuickNotesApp";
import { installStageHooks } from "../../stage/hooks";

installCommands("quicknotes");
applyInitialLook();
void installStageHooks("quick-notes");
installNativeMenuGuard();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QuickNotesApp />
      <TooltipHost />
      <MenuHost />
    </ErrorBoundary>
    {/* This window has no toasts: its errors go to the log, also after a crash. */}
    <LogWindowErrors source="Quick notes" />
  </React.StrictMode>,
);
