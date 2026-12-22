import { flushAutosaves, shownToasts } from "@burrow/ui";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, type HubView } from "../../api";
import { resetStore, useStore } from "../../state/store";
import { settings } from "../../test/settings";
import { Board } from "./Board";

const mocked = vi.mocked(api, true);

async function renderBoard(patch: Partial<HubView> = {}) {
  const hub = { ...(await api.hubView()), day: "2026-10-24", date: "24 October 2026", isToday: true, ...patch };
  resetStore({ settings: settings(), hub });
  render(<Board />);
}

describe("Board", () => {
  beforeEach(() => vi.clearAllMocks());

  afterEach(() => flushAutosaves());

  describe("inspector toggle", () => {
    it("is pressed and offers to hide the inspector while it is shown", async () => {
      await renderBoard();
      expect(screen.getByRole("button", { name: "Hide Inspector" })).toHaveAttribute("aria-pressed", "true");
    });

    it("hides the inspector and then offers to show it", async () => {
      await renderBoard();
      await userEvent.click(screen.getByRole("button", { name: "Hide Inspector" }));
      expect(screen.getByRole("button", { name: "Show Inspector" })).toHaveAttribute("aria-pressed", "false");
      expect(useStore.getState().uiState.inspectorHidden).toBe(true);
    });

    it("shows the inspector again on a second click", async () => {
      await renderBoard();
      await userEvent.click(screen.getByRole("button", { name: "Hide Inspector" }));
      await userEvent.click(screen.getByRole("button", { name: "Show Inspector" }));
      expect(screen.getByRole("button", { name: "Hide Inspector" })).toHaveAttribute("aria-pressed", "true");
    });
  });

  describe("changing the day", () => {
    const withEvent = (hub: HubView, day: string): HubView => ({
      ...hub,
      day,
      events: {
        timeline: { hours: [], workHours: null, fullDay: [], blocks: [{ key: "a", span: { from: 0.1, to: 0.2 }, label: "09:00–09:30 Standup", past: false, follows: false }], now: null },
        rows: [{ key: "a", title: "Standup", time: "09:00–09:30", calendar: "Work", meeting: null, past: false }],
      },
    });

    it("clears the highlighted event when another day takes its place under the pointer", async () => {
      await renderBoard();
      const hub = useStore.getState().hub!;
      act(() => useStore.setState({ hub: withEvent(hub, "2026-10-24") }));
      const row = () => screen.getByText("Standup").closest("[data-highlighted]")!;
      await userEvent.hover(row());
      expect(row()).toHaveAttribute("data-highlighted", "true");

      act(() => useStore.setState({ hub: withEvent({ ...hub, isToday: false }, "2026-10-25") }));
      expect(row()).toHaveAttribute("data-highlighted", "false");
    });
  });

  describe("TimeTracker button", () => {
    it("opens TimeTracker on today", async () => {
      await renderBoard();
      await userEvent.click(screen.getByRole("button", { name: "Open in TimeTracker" }));
      expect(mocked.runCommand).toHaveBeenCalledWith("timetracker:show");
    });

    it("shows another day in TimeTracker through its date", async () => {
      await renderBoard({ isToday: false, timetracker: { command: "timetracker:show:2026-10-24", label: "Show 24 October 2026 in TimeTracker" } });
      await userEvent.click(screen.getByRole("button", { name: "Show 24 October 2026 in TimeTracker" }));
      expect(mocked.runCommand).toHaveBeenCalledWith("timetracker:show:2026-10-24");
    });

    it("toasts when TimeTracker cannot be opened", async () => {
      mocked.runCommand.mockRejectedValueOnce({ kind: "timetrackerNotRunning", message: "It isn't running", code: null });
      await renderBoard();
      await userEvent.click(screen.getByRole("button", { name: "Open in TimeTracker" }));
      await vi.waitFor(() => expect(shownToasts().map((t) => t.message)).toContain("Couldn't open TimeTracker: It isn't running"));
    });
  });
});
