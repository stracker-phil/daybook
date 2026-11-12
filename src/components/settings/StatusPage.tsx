import { runBusCommand } from "../../state/requests";
import { Group, Row } from "./controls";
import { DiagnosticsGroups } from "./DiagnosticsGroups";
import { useDiagnostics } from "./useStatusInfo";

const openLogFolder = () => runBusCommand("app:logs", "Couldn't open the log folder");

/** Settings → Status: the diagnostics Rust reports, then where the action log is written. */
export function StatusPage() {
  const diagnostics = useDiagnostics();
  return (
    <>
      {diagnostics.error && !diagnostics.data && <p className="settings-alert" role="alert">{diagnostics.error.message}</p>}
      {diagnostics.data && <DiagnosticsGroups groups={diagnostics.data.groups} onRan={diagnostics.reload} />}
      <Group title="Action log" anchor="status.action-log">
        <Row label="Actions.log" anchor="status.actions-log" description="What Daybook sent to Obsidian, Slack and TimeTracker, and what triggered it.">
          <button type="button" className="btn" onClick={openLogFolder}>
            Open Log Folder
          </button>
        </Row>
      </Group>
    </>
  );
}
