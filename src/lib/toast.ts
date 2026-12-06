import { toast } from "@burrow/ui";
import { api, toAppError } from "../api";

/** Writes to the app's log; a failed write is dropped, since there is nowhere left to report it. */
export function logError(message: string) {
  void api.logError(message).catch(() => {});
}

/** An error toast that also goes to the log. */
export function toastError(message: string) {
  logError(message);
  toast("error", message);
}

/** What nothing caught in a window with toasts (`useWindowErrors`). */
export function toastUnexpected(error: unknown) {
  toastError(`Unexpected error: ${toAppError(error).message}`);
}
