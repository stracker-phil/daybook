import { unlisten, useApiResult } from "@burrow/ui";
import { useEffect } from "react";
import { api } from "../../api";

/** Calendar access and this Mac's event calendars, read again whenever a calendar or the access changes. */
export function useCalendarInfo() {
  const result = useApiResult("calendar", api.calendarInfo, { keepData: true });
  const { reload } = result;
  useEffect(() => {
    const subscription = api.onCalendarChanged(reload);
    return () => unlisten(subscription);
  }, [reload]);
  return result;
}
