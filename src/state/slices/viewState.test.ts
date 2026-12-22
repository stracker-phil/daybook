import { flushAutosaves, shownToasts } from "@burrow/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, EMPTY_UI_STATE } from "../../api";
import { resetStore, useStore } from "../store";

const mocked = vi.mocked(api, true);

describe("view state slice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    resetStore();
  });

  afterEach(async () => {
    await flushAutosaves();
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
    it("hides the sidebar and saves the layout after the delay", async () => {
      useStore.getState().toggleSidebar();
      expect(useStore.getState().uiState.sidebarHidden).toBe(true);
      expect(mocked.setUiState).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(500);
      expect(mocked.setUiState).toHaveBeenLastCalledWith(expect.objectContaining({ sidebarHidden: true }));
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

    it("saves the folded groups after the delay", async () => {
      useStore.getState().toggleTodoGroup("Today");
      await vi.advanceTimersByTimeAsync(500);
      expect(mocked.setUiState).toHaveBeenLastCalledWith(expect.objectContaining({ collapsedTodoGroups: ["Today"] }));
    });
  });

  describe("saving the layout", () => {
    it("saves the last layout after several quick changes", async () => {
      useStore.getState().toggleSidebar();
      await vi.advanceTimersByTimeAsync(100);
      useStore.getState().toggleInspector();
      await vi.advanceTimersByTimeAsync(100);
      useStore.getState().toggleTodoGroup("Today");
      expect(mocked.setUiState).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(500);
      expect(mocked.setUiState).toHaveBeenLastCalledWith(
        expect.objectContaining({ sidebarHidden: true, inspectorHidden: true, collapsedTodoGroups: ["Today"] }),
      );
    });

    it("waits while changes keep coming less than 500 ms apart", async () => {
      useStore.getState().toggleSidebar();
      await vi.advanceTimersByTimeAsync(400);
      useStore.getState().toggleInspector();
      await vi.advanceTimersByTimeAsync(400);
      expect(mocked.setUiState).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(100);
      expect(mocked.setUiState).toHaveBeenLastCalledWith(expect.objectContaining({ sidebarHidden: true, inspectorHidden: true }));
    });

    it("saves at most 2 s after the first unsaved change during steady changes", async () => {
      useStore.getState().toggleSidebar();
      for (let i = 0; i < 6; i++) {
        await vi.advanceTimersByTimeAsync(300);
        useStore.getState().toggleSidebar();
      }
      await vi.advanceTimersByTimeAsync(199);
      expect(mocked.setUiState).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(mocked.setUiState).toHaveBeenLastCalledWith(expect.objectContaining({ sidebarHidden: true }));
    });

    it("saves a pending change at once on flushAutosaves", async () => {
      useStore.getState().toggleSidebar();
      expect(mocked.setUiState).not.toHaveBeenCalled();
      await flushAutosaves();
      expect(mocked.setUiState).toHaveBeenLastCalledWith(expect.objectContaining({ sidebarHidden: true }));
    });

    it("toasts when saving the layout fails", async () => {
      mocked.setUiState.mockRejectedValueOnce({ kind: "io", message: "Read-only", code: null });
      useStore.getState().toggleSidebar();
      await vi.advanceTimersByTimeAsync(500);
      expect(shownToasts()[0]?.message).toBe("Could not save the window layout: Read-only");
    });
  });
});
