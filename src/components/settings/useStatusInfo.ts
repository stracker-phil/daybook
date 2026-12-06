import { useApiResult } from "@burrow/ui";
import { useEffect } from "react";
import { api, toAppError } from "../../api";

/** Diagnostics, read when the page shows and again when the window comes back to the front. */
export function useDiagnostics() {
  const result = useApiResult("diagnostics", api.diagnosticsGet, { keepData: true, toError: toAppError });
  const { reload } = result;
  useEffect(() => {
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [reload]);
  return result;
}
