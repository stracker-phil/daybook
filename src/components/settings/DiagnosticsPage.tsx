import { InlineAlert } from "@burrow/ui";
import { DiagnosticsGroups } from "./DiagnosticsGroups";
import { useDiagnostics } from "./useStatusInfo";

/** Settings → Diagnostics: what Rust reports about the connections, permissions and automation. */
export function DiagnosticsPage() {
  const diagnostics = useDiagnostics();
  return (
    <>
      {diagnostics.error && !diagnostics.data && (
        <InlineAlert title="Couldn't read the diagnostics." action={{ label: "Try Again", run: diagnostics.reload }}>
          {diagnostics.error.message}
        </InlineAlert>
      )}
      {diagnostics.data && <DiagnosticsGroups groups={diagnostics.data.groups} onRan={diagnostics.reload} />}
    </>
  );
}
