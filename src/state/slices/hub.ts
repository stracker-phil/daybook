import { api, type HubView } from "../../api";
import { fail } from "../requests";
import type { Slice } from "../store";

export interface HubSlice {
  /** What the Daybook window shows; `null` until it loads. */
  hub: HubView | null;
  /** The day shown (`YYYY-MM-DD`); `null` is today, so the window follows midnight. */
  shownDay: string | null;
  loadHub: () => Promise<void>;
  /** Shows another day read-only; `null` returns to today. */
  showDay: (day: string | null) => void;
}

export const hubSlice: Slice<HubSlice> = {
  create: (set, get) => {
    let loading: Promise<void> | null = null;
    let askedAgain = false;

    const loadOnce = async () => {
      const day = get().shownDay;
      try {
        const hub = await api.hubView(day ?? undefined);
        // A load for a day no longer shown must not replace the newer one. Today's date shows today.
        if (get().shownDay === day) set({ hub, shownDay: hub.isToday ? null : day });
      } catch (e) {
        fail(e, "Could not load the Daybook window");
      }
    };

    return {
      hub: null,
      shownDay: null,

      /** One load at a time, so an older answer never lands after a newer one; changes meanwhile load once more. */
      loadHub() {
        if (loading) {
          askedAgain = true;
          return loading;
        }
        loading = (async () => {
          do {
            askedAgain = false;
            await loadOnce();
          } while (askedAgain);
        })().finally(() => {
          loading = null;
        });
        return loading;
      },

      showDay(day) {
        set({ shownDay: day });
        void get().loadHub();
      },
    };
  },
};
