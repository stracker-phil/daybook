import React from "react";
import ReactDOM from "react-dom/client";
import { WindowRoot } from "@burrow/ui";
import { applyInitialLook } from "../../lib/theme";
import { logError, logUncaught, openLogFolder } from "../../lib/windowErrors";
import "../../styles";
import "./panel.css";
import "./search/search.css";
import { PanelApp } from "./PanelApp";
import { installStageHooks } from "../../stage/hooks";

applyInitialLook();
void installStageHooks("panel");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <WindowRoot onError={logUncaught("Overlay")} onCrash={logError} onOpenLog={openLogFolder}>
      <PanelApp />
    </WindowRoot>
  </React.StrictMode>,
);
