import { DiagnosticsGroups as BurrowDiagnosticsGroups, type DiagnosticGroup } from "@burrow/ui";
import { api, type StatusGroup, type StatusRow } from "../../api";
import { fail } from "../../state/requests";
import { Unindexed } from "./controls";

/** The button that runs a row's command; the groups are read again afterwards, whether it worked or not. */
function CommandButton({ command, label, onRan }: { command: string; label: string; onRan: () => void }) {
  const run = async () => {
    try {
      await api.runCommand(command);
    } catch (e) {
      fail(e, `Couldn't run ${label}`);
    }
    onRan();
  };
  return (
    <button type="button" className="btn" onClick={() => void run()}>
      {label}
    </button>
  );
}

const withAction = ({ command, commandLabel, ...row }: StatusRow, onRan: () => void) => ({
  ...row,
  action: command && commandLabel ? <CommandButton command={command} label={commandLabel} onRan={onRan} /> : undefined,
});

/** Rust's Status groups on Burrow's `DiagnosticsGroups`: a value copies on a click, a row's command is its button. */
export function DiagnosticsGroups({ groups, onRan }: { groups: StatusGroup[]; onRan: () => void }) {
  const shown: DiagnosticGroup[] = groups.map((group) => ({ ...group, rows: group.rows.map((row) => withAction(row, onRan)) }));
  return (
    <Unindexed>
      <BurrowDiagnosticsGroups groups={shown} />
    </Unindexed>
  );
}
