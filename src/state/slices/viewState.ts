import { createAutosave } from "@burrow/ui";
import { EMPTY_UI_STATE, api, type UiState } from "../../api";
import { fail } from "../requests";
import type { Slice } from "../store";

export interface ViewStateSlice {
  /** Window layout that survives a restart (sidebar, inspector, the board's and inspector's choices). */
  uiState: UiState;
  loadUiState: () => Promise<void>;
  toggleSidebar: () => void;
  toggleInspector: () => void;
  /** The board's events list: only today's events that aren't over, or all. */
  toggleHidePastEvents: () => void;
  /** Folds or unfolds one of the inspector's todo groups. */
  toggleTodoGroup: (label: string) => void;
  /** The inspector's tab: the open todos or the day's activity. */
  setInspectorTab: (tab: UiState["inspectorTab"]) => void;
  /** Target of the `show_activity_tab` event. */
  showActivityTab: () => void;
}

export const viewStateSlice: Slice<ViewStateSlice> = {
  create: (set, get) => {
    // Per slice instance, so `resetStore` starts a fresh one.
    const uiStateAutosave = createAutosave<UiState>({
      delayMs: 500,
      maxWaitMs: 2000,
      save: (ui) => api.setUiState(ui).then(() => {}),
      onError: (e) => fail(e, "Could not save the window layout"),
    });
    const patchUiState = (patch: (current: UiState) => Partial<UiState>) => {
      const ui: UiState = { ...get().uiState, ...patch(get().uiState) };
      set({ uiState: ui });
      uiStateAutosave.change(ui);
    };

    return {
      uiState: EMPTY_UI_STATE,

      async loadUiState() {
        try {
          set({ uiState: await api.getUiState() });
        } catch (e) {
          fail(e, "Could not load the window layout");
        }
      },

      toggleSidebar() {
        patchUiState((current) => ({ sidebarHidden: !current.sidebarHidden }));
      },

      toggleInspector() {
        patchUiState((current) => ({ inspectorHidden: !current.inspectorHidden }));
      },

      toggleHidePastEvents() {
        patchUiState((current) => ({ hidePastEvents: !current.hidePastEvents }));
      },

      toggleTodoGroup(label) {
        patchUiState(({ collapsedTodoGroups: folded }) => ({
          collapsedTodoGroups: folded.includes(label) ? folded.filter((group) => group !== label) : [...folded, label],
        }));
      },

      setInspectorTab(tab) {
        patchUiState(() => ({ inspectorTab: tab }));
      },

      showActivityTab() {
        patchUiState(() => ({ inspectorTab: "activity", inspectorHidden: false }));
      },
    };
  },
};
