import { DiagnosticsGroups } from "./DiagnosticsGroups";
import { useDiagnostics } from "./useStatusInfo";

/** Settings → Diagnostics: what Rust reports about the connections, permissions and automation. */
export function DiagnosticsPage() {
  const diagnostics = useDiagnostics();
  return (
    <>
      {diagnostics.error && !diagnostics.data && <p className="settings-alert" role="alert">{diagnostics.error.message}</p>}
      {diagnostics.data && <DiagnosticsGroups groups={diagnostics.data.groups} onRan={diagnostics.reload} />}
    </>
  );
}
