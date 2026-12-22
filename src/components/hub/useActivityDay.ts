import { isDocumentVisible, onShown, unlisten, useApiResult } from "@burrow/ui";
import { useCallback, useEffect } from "react";
import { api } from "../../api";
import { fail } from "../../state/requests";

/** TimeTracker's day for the Activity tab; re-reads while shown so a running span and the total stay current. A
 *  hidden window skips the reloads and catches up when it shows again. */
export function useActivityDay(day: string) {
  const fetcher = useCallback(() => api.timetrackerDay(day), [day]);
  const result = useApiResult(`activity:${day}`, fetcher, { keepData: true, onError: (e) => fail(e, "Couldn't read TimeTracker's day") });
  const { reload } = result;

  useEffect(() => {
    const whileShown = () => isDocumentVisible() && reload();
    const everyMinute = window.setInterval(whileShown, 60_000);
    window.addEventListener("focus", reload);
    const stopShown = onShown(reload);
    const subscription = api.onActivityChanged(whileShown);
    return () => {
      window.clearInterval(everyMinute);
      window.removeEventListener("focus", reload);
      stopShown();
      unlisten(subscription);
    };
  }, [reload]);

  return result;
}
