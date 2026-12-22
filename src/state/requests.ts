import { createErrorReporting } from "@burrow/ui";
import { api, toAppError } from "../api";

/** Failures show as an error toast `<failure>: <reason>`; the log gets `<failure> (<kind>)`. `refusalOf` answers a
 *  field's commit with Rust's field error instead. */
export const { fail, attempt, succeeded, refusalOf, showError, reportUncaught } = createErrorReporting({
  readError: toAppError,
  log: api.logError,
});

/** Runs a command of the Rust command bus; a failure shows as `failure: <reason>`. */
export function runBusCommand(id: string, failure: string) {
  void api.runCommand(id).catch((e: unknown) => fail(e, failure));
}
