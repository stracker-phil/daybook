import React from "react";
import ReactDOM from "react-dom/client";
import { installNativeMenuGuard } from "@burrow/ui";
import { RailWindowRoot } from "../../components/RailWindowRoot";
import { applyInitialLook } from "../../lib/theme";
import "../../styles";
import "./rail.css";
import { RailApp } from "./RailApp";
import { installStageHooks } from "../../stage/hooks";

applyInitialLook();
void installStageHooks("rail");
installNativeMenuGuard();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <RailWindowRoot source="Rail">
      <RailApp />
    </RailWindowRoot>
  </React.StrictMode>,
);
