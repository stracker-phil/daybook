import React from "react";
import ReactDOM from "react-dom/client";
import { installNativeMenuGuard } from "@burrow/ui";
import { RailWindowRoot } from "../../components/RailWindowRoot";
import { applyEntryLook } from "../../lib/theme";
import "../../styles";
import "./railtip.css";
import { RailTipApp } from "./RailTipApp";

applyEntryLook();
installNativeMenuGuard();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <RailWindowRoot source="Rail tooltip">
      <RailTipApp />
    </RailWindowRoot>
  </React.StrictMode>,
);
