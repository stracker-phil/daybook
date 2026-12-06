import { createRequestHelpers } from "@burrow/ui";
import { api, toAppError } from "../api";
import { toastError } from "../lib/toast";

/** Calls whose failure shows as an error toast `<failure>: <reason>`, which also goes to the log. */
export const { fail, attempt, succeeded } = createRequestHelpers({ messageOf: (e) => toAppError(e).message, report: toastError });

/** Runs a command of the Rust command bus; a failure shows as `failure: <reason>`. */
export function runBusCommand(id: string, failure: string) {
  void api.runCommand(id).catch((e: unknown) => fail(e, failure));
}
