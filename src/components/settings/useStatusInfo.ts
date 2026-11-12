import { useEffect } from "react";
import { api } from "../../api";
import { useApiResult } from "../../lib/useApiResult";

/** Diagnostics, read when the page shows and again when the window comes back to the front. */
export function useDiagnostics() {
  const result = useApiResult("diagnostics", api.diagnosticsGet, { keepData: true });
  const { reload } = result;
  useEffect(() => {
    window.addEventListener("focus", reload);
    return () => window.removeEventListener("focus", reload);
  }, [reload]);
  return result;
}
