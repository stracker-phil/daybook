import { ErrorBoundary as CrashScreen, useWindowErrors } from "@burrow/ui";
import { useMemo, type ReactNode } from "react";
import { logError, logUncaught, openLogFolder } from "../lib/windowErrors";

/** Rail windows are never key, so they skip `WindowRoot`, which dims a window that isn't. */
export function RailWindowRoot({ source, children }: { source: string; children: ReactNode }) {
  useWindowErrors(useMemo(() => logUncaught(source), [source]));
  return (
    <CrashScreen onCrash={logError} onOpenLog={openLogFolder}>
      {children}
    </CrashScreen>
  );
}
