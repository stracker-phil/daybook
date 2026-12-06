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
    const patchUiState = (patch: (current: UiState) => Partial<UiState>) => {
      const ui: UiState = { ...get().uiState, ...patch(get().uiState) };
      set({ uiState: ui });
      persistUiState(ui);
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

type Timer = ReturnType<typeof setTimeout>;
let pending: { ui: UiState; timer: Timer; deadline: Timer } | null = null;

const WRITE_DELAY_MS = 500;
const MAX_WAIT_MS = 2000;

/** Debounces layout writes; a steady stream of changes still saves at least every `MAX_WAIT_MS`. */
function persistUiState(ui: UiState) {
  if (pending) clearTimeout(pending.timer);
  const deadline = pending?.deadline ?? setTimeout(writeUiState, MAX_WAIT_MS);
  pending = { ui, timer: setTimeout(writeUiState, WRITE_DELAY_MS), deadline };
}

function writeUiState() {
  if (!pending) return;
  const { ui, timer, deadline } = pending;
  clearTimeout(timer);
  clearTimeout(deadline);
  pending = null;
  void api.setUiState(ui).catch((e) => fail(e, "Could not save the window layout"));
}

/** Writes a debounced layout change now; called when the window unloads. */
export function flushUiState() {
  writeUiState();
}
