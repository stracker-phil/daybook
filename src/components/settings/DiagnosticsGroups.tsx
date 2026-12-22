import { DiagnosticsGroups as BurrowDiagnosticsGroups, statusDiagnostics } from "@burrow/ui";
import { api, type StatusGroup } from "../../api";
import { fail } from "../../state/requests";
import { Unindexed } from "./controls";

/** Rust's Status groups on Burrow's `DiagnosticsGroups`: a value copies on a click, a row's command is its button;
 *  the groups are read again afterwards, whether the command worked or not. */
export function DiagnosticsGroups({ groups, onRan }: { groups: StatusGroup[]; onRan: () => void }) {
  const labelOf = (command: string) => groups.flatMap((group) => group.rows).find((row) => row.command === command)?.commandLabel ?? command;
  const run = async (command: string) => {
    try {
      await api.runCommand(command);
    } catch (e) {
      fail(e, `Couldn't run ${labelOf(command)}`);
    }
    onRan();
  };
  return (
    <Unindexed>
      <BurrowDiagnosticsGroups groups={statusDiagnostics(groups, run)} />
    </Unindexed>
  );
}
