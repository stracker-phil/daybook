import { useCallback, type ReactNode } from "react";
import { ErrorBoundary as CrashScreen, useWindowErrors } from "@burrow/ui";
import { api, toAppError } from "../api";
import { logError } from "../lib/toast";

const openLogFolder = () => void api.openLogFolder().catch(() => {});

/** Burrow's crash screen, wired to the log. */
export function ErrorBoundary({ children }: { children: ReactNode }) {
  return (
    <CrashScreen onCrash={logError} onOpenLog={openLogFolder}>
      {children}
    </CrashScreen>
  );
}

/** Logs what nothing caught in a window without toasts, as `<source>: <message>`. */
export function LogWindowErrors({ source }: { source: string }) {
  const report = useCallback((error: unknown) => logError(`${source}: ${toAppError(error).message}`), [source]);
  useWindowErrors(report);
  return null;
}
