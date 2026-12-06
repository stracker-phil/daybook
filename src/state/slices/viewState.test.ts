import { shownToasts } from "@burrow/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, EMPTY_UI_STATE } from "../../api";
import { flushUiState, resetStore, useStore } from "../store";

const mocked = vi.mocked(api, true);

describe("view state slice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    resetStore();
  });

  afterEach(() => {
    flushUiState();
    vi.useRealTimers();
  });

  describe("loadUiState", () => {
    it("takes the layout Rust stored", async () => {
      mocked.getUiState.mockResolvedValueOnce({ ...EMPTY_UI_STATE, sidebarHidden: true, inspectorHidden: true });
      await useStore.getState().loadUiState();
      expect(useStore.getState().uiState).toMatchObject({ sidebarHidden: true, inspectorHidden: true });
    });

    it("toasts and keeps the empty layout when loading fails", async () => {
      mocked.getUiState.mockRejectedValueOnce({ kind: "io", message: "Disk full", code: null });
      await useStore.getState().loadUiState();
      expect(useStore.getState().uiState).toEqual(EMPTY_UI_STATE);
      expect(shownToasts()[0]).toMatchObject({ kind: "error", message: "Could not load the window layout: Disk full" });
    });
  });

  describe("toggleSidebar", () => {
    it("hides the sidebar and writes the layout after the debounce", () => {
      useStore.getState().toggleSidebar();
      expect(useStore.getState().uiState.sidebarHidden).toBe(true);
      expect(mocked.setUiState).not.toHaveBeenCalled();
      vi.advanceTimersByTime(500);
      expect(mocked.setUiState).toHaveBeenCalledWith(expect.objectContaining({ sidebarHidden: true }));
    });

    it("shows a hidden sidebar again", () => {
      useStore.getState().toggleSidebar();
      useStore.getState().toggleSidebar();
      expect(useStore.getState().uiState.sidebarHidden).toBe(false);
    });
  });

  describe("toggleTodoGroup", () => {
    it("folds a group and unfolds it again", () => {
      useStore.getState().toggleTodoGroup("Today");
      expect(useStore.getState().uiState.collapsedTodoGroups).toEqual(["Today"]);
      useStore.getState().toggleTodoGroup("Today");
      expect(useStore.getState().uiState.collapsedTodoGroups).toEqual([]);
    });

    it("keeps the other folded groups", () => {
      useStore.getState().toggleTodoGroup("Today");
      useStore.getState().toggleTodoGroup("Last week");
      useStore.getState().toggleTodoGroup("Today");
      expect(useStore.getState().uiState.collapsedTodoGroups).toEqual(["Last week"]);
    });

    it("writes the folded groups after the debounce", () => {
      useStore.getState().toggleTodoGroup("Today");
      vi.advanceTimersByTime(500);
      expect(mocked.setUiState).toHaveBeenCalledWith(expect.objectContaining({ collapsedTodoGroups: ["Today"] }));
    });
  });

  describe("writing the layout", () => {
    it("waits while changes keep coming less than 500 ms apart", () => {
      useStore.getState().toggleSidebar();
      vi.advanceTimersByTime(400);
      useStore.getState().toggleInspector();
      vi.advanceTimersByTime(400);
      expect(mocked.setUiState).not.toHaveBeenCalled();
      vi.advanceTimersByTime(100);
      expect(mocked.setUiState).toHaveBeenCalledWith(expect.objectContaining({ sidebarHidden: true, inspectorHidden: true }));
    });

    it("writes at most 2 s after the first unsaved change during steady changes", () => {
      useStore.getState().toggleSidebar();
      for (let i = 0; i < 6; i++) {
        vi.advanceTimersByTime(300);
        useStore.getState().toggleSidebar();
      }
      vi.advanceTimersByTime(199);
      expect(mocked.setUiState).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(mocked.setUiState).toHaveBeenCalledWith(expect.objectContaining({ sidebarHidden: true }));
    });

    it("starts a new 2 s window with the next change after a write", () => {
      useStore.getState().toggleSidebar();
      vi.advanceTimersByTime(500);
      mocked.setUiState.mockClear();
      useStore.getState().toggleSidebar();
      for (let i = 0; i < 4; i++) {
        vi.advanceTimersByTime(400);
        useStore.getState().toggleInspector();
      }
      vi.advanceTimersByTime(399);
      expect(mocked.setUiState).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(mocked.setUiState).toHaveBeenCalledWith(expect.objectContaining({ sidebarHidden: false }));
    });
  });

  it("toasts when saving the layout fails", async () => {
    mocked.setUiState.mockRejectedValueOnce({ kind: "io", message: "Read-only", code: null });
    useStore.getState().toggleSidebar();
    await vi.advanceTimersByTimeAsync(500);
    expect(shownToasts()[0]?.message).toBe("Could not save the window layout: Read-only");
  });
});
