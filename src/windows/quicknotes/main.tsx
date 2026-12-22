import React from "react";
import ReactDOM from "react-dom/client";
import { WindowRoot } from "@burrow/ui";
import { applyInitialLook } from "../../lib/theme";
import { logError, logUncaught, openLogFolder } from "../../lib/windowErrors";
import "../../styles";
import "./quicknotes.css";
import { QuickNotesApp } from "./QuickNotesApp";
import { installStageHooks } from "../../stage/hooks";

applyInitialLook();
void installStageHooks("quick-notes");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <WindowRoot onError={logUncaught("Quick notes")} onCrash={logError} onOpenLog={openLogFolder}>
      <QuickNotesApp />
    </WindowRoot>
  </React.StrictMode>,
);
