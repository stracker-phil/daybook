import { createRequestHelpers } from "@burrow/ui";
import { api, toAppError } from "../api";
import { toastError } from "../lib/toast";

/** Rust's message for the one field a call refused (`AppError::InvalidField`), without its path. */
function fieldMessageOf(e: unknown): string | null {
  const error = toAppError(e);
  return error.kind === "invalid_input" ? (error.field?.message ?? null) : null;
}

/** Calls whose failure shows as an error toast `<failure>: <reason>`, which also goes to the log; `refusalOf`
 *  answers a field's commit with Rust's field error instead. */
export const { fail, attempt, succeeded, refusalOf } = createRequestHelpers({ messageOf: (e) => toAppError(e).message, fieldMessageOf, report: toastError });

/** Runs a command of the Rust command bus; a failure shows as `failure: <reason>`. */
export function runBusCommand(id: string, failure: string) {
  void api.runCommand(id).catch((e: unknown) => fail(e, failure));
}
