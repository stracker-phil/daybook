import { api, toAppError } from "../api";

/** Writes to the app's log; a failed write is dropped, since there is nowhere left to report it. */
export function logError(line: string) {
  void api.logError(line).catch(() => {});
}

export const openLogFolder = () => void api.openLogFolder().catch(() => {});

/** For a window without toasts: logs `<source>: uncaught error (<kind>)`, never the message. */
export const logUncaught = (source: string) => (error: unknown) => logError(`${source}: uncaught error (${toAppError(error).kind})`);
