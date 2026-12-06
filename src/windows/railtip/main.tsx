import React from "react";
import ReactDOM from "react-dom/client";
import { ErrorBoundary, LogWindowErrors } from "../../components/ErrorBoundary";
import { installNativeMenuGuard } from "../../lib/nativeMenu";
import { applyInitialLook } from "../../lib/theme";
import "../../styles";
import "./railtip.css";
import { RailTipApp } from "./RailTipApp";

applyInitialLook();
installNativeMenuGuard();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <RailTipApp />
    </ErrorBoundary>
    {/* This window has no toasts: its errors go to the log, also after a crash. */}
    <LogWindowErrors source="Rail tooltip" />
  </React.StrictMode>,
);
