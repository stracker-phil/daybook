import { shownToasts } from "@burrow/ui";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, type DayActivity, type DayActivityCard, type HubView, type TimeTrackerDay } from "../../api";
import { resetStore } from "../../state/store";
import { ActivityTab } from "./ActivityTab";

const mocked = vi.mocked(api, true);

const card = (patch: Partial<DayActivityCard> = {}): DayActivityCard => ({
  id: "c1",
  title: "Fix sync",
  subtitle: "Apollo · Acme",
  tag: null,
  spans: "09:00–10:25",
  spanCount: 1,
  duration: "1h 25m",
  durationMs: 5_100_000,
  color: "blue",
  shade: 4,
  running: false,
  suggestedBy: null,
  ...patch,
});

const activity = (patch: Partial<DayActivity> = {}): DayActivity => ({
  day: "2026-10-24",
  isToday: true,
  cards: [card()],
  total: "1h 25m",
  totalMs: 5_100_000,
  empty: null,
  running: false,
  ...patch,
});

const day = (patch: Partial<DayActivity> = {}): TimeTrackerDay => ({ state: "available", activity: activity(patch) });

let hub: HubView;

async function renderTab() {
  hub = { ...(await api.hubView()), day: "2026-10-24" };
  resetStore();
  return render(<ActivityTab hub={hub} />);
}

const toastMessages = () => shownToasts().map((t) => t.message);

describe("ActivityTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.timetrackerDay.mockImplementation(async (d: string) => day({ day: d }));
  });

  afterEach(() => vi.useRealTimers());

  it("reads TimeTracker's day for the shown day and lists its recorded total and cards", async () => {
    await renderTab();
    expect(await screen.findByText("Recorded")).toBeInTheDocument();
    expect(mocked.timetrackerDay).toHaveBeenCalledWith("2026-10-24");
    const recorded = screen.getByText("Recorded").parentElement as HTMLElement;
    expect(within(recorded).getByText("1h 25m")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fix sync, 1h 25m" })).toBeInTheDocument();
  });

  describe("cards", () => {
    it("lists one card per entry in the given order", async () => {
      mocked.timetrackerDay.mockResolvedValue(
        day({
          cards: [
            card({ id: "a", title: "Review plan", duration: "30m" }),
            card({ id: "b", title: "Fix sync", duration: "1h 25m" }),
            card({ id: "c", title: "Write notes", duration: "10m" }),
          ],
        }),
      );
      await renderTab();
      await screen.findByText("Recorded");
      const names = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));
      expect(names).toEqual(["Review plan, 30m", "Fix sync, 1h 25m", "Write notes, 10m"]);
    });

    it("shows a card's title, subtitle, tag and duration", async () => {
      mocked.timetrackerDay.mockResolvedValue(day({ cards: [card({ tag: "Review" })] }));
      await renderTab();
      const el = await screen.findByRole("button", { name: "Fix sync, 1h 25m" });
      expect(within(el).getByText("Fix sync")).toBeInTheDocument();
      expect(within(el).getByText("Apollo · Acme")).toBeInTheDocument();
      expect(within(el).getByText("Review")).toBeInTheDocument();
      expect(within(el).getByText("1h 25m")).toBeInTheDocument();
    });

    it("leaves out the subtitle and tag when there are none", async () => {
      mocked.timetrackerDay.mockResolvedValue(day({ cards: [card({ subtitle: null, tag: null })] }));
      await renderTab();
      const el = await screen.findByRole("button", { name: "Fix sync, 1h 25m" });
      expect(el).toHaveTextContent(/^Fix sync1h 25m$/);
    });

    it("says how many times a card was recorded when it has several spans", async () => {
      mocked.timetrackerDay.mockResolvedValue(day({ cards: [card({ spanCount: 3 })] }));
      await renderTab();
      expect(await screen.findByText("3 times")).toBeInTheDocument();
    });

    it("says nothing about times for a single span", async () => {
      await renderTab();
      await screen.findByText("Recorded");
      expect(screen.queryByText(/times/)).not.toBeInTheDocument();
    });

    it("lists the spans on hover", async () => {
      await renderTab();
      expect(await screen.findByRole("button", { name: "Fix sync, 1h 25m" })).toHaveAttribute("title", "09:00–10:25");
    });

    it("shows who suggested a suggestion but not for a recording", async () => {
      mocked.timetrackerDay.mockResolvedValue(
        day({
          cards: [
            card({ id: "s", title: "Plan sprint", duration: "45m", suggestedBy: "Suggested by Calendar" }),
            card({ id: "r", title: "Fix sync" }),
          ],
        }),
      );
      await renderTab();
      const suggestion = await screen.findByRole("button", { name: "Plan sprint, 45m" });
      expect(within(suggestion).getByText("Suggested by Calendar")).toBeInTheDocument();
      expect(screen.getAllByText(/Suggested by/)).toHaveLength(1);
    });
  });

  describe("opening the day in TimeTracker", () => {
    it("runs the shown day's command when a card is clicked", async () => {
      await renderTab();
      await userEvent.click(await screen.findByRole("button", { name: "Fix sync, 1h 25m" }));
      expect(mocked.runCommand).toHaveBeenCalledWith(hub.timetracker.command);
    });

    it.each([["{Enter}"], [" "]])("runs the command when a focused card gets %j", async (key) => {
      await renderTab();
      const el = await screen.findByRole("button", { name: "Fix sync, 1h 25m" });
      await userEvent.tab();
      expect(el).toHaveFocus();
      await userEvent.keyboard(key);
      expect(mocked.runCommand).toHaveBeenCalledWith(hub.timetracker.command);
    });

    it("toasts when TimeTracker cannot be opened from a card", async () => {
      mocked.runCommand.mockRejectedValueOnce({ kind: "io", message: "Not installed", code: null });
      await renderTab();
      await userEvent.click(await screen.findByRole("button", { name: "Fix sync, 1h 25m" }));
      await vi.waitFor(() => expect(toastMessages()).toContain("Couldn't open TimeTracker: Not installed"));
    });
  });

  describe("without TimeTracker", () => {
    beforeEach(() => mocked.timetrackerDay.mockResolvedValue({ state: "notRunning", activity: null }));

    it("says TimeTracker isn't running and opens it from the button", async () => {
      await renderTab();
      expect(await screen.findByText("TimeTracker isn't running")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Open TimeTracker" }));
      expect(mocked.runCommand).toHaveBeenCalledWith(hub.timetracker.command);
    });

    it("toasts when TimeTracker cannot be opened", async () => {
      mocked.runCommand.mockRejectedValueOnce({ kind: "io", message: "Not installed", code: null });
      await renderTab();
      await userEvent.click(await screen.findByRole("button", { name: "Open TimeTracker" }));
      await vi.waitFor(() => expect(toastMessages()).toContain("Couldn't open TimeTracker: Not installed"));
    });
  });

  describe("an empty day", () => {
    it("shows the empty text as given, with no cards", async () => {
      mocked.timetrackerDay.mockResolvedValue(day({ cards: [], total: "0m", totalMs: 0, empty: "Nothing recorded yet" }));
      await renderTab();
      expect(await screen.findByText("Nothing recorded yet")).toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("shows no empty text once there are cards", async () => {
      await renderTab();
      await screen.findByText("Recorded");
      expect(screen.queryByText(/Nothing recorded/)).not.toBeInTheDocument();
    });
  });

  it("shows nothing while the day of the data differs from the shown day", async () => {
    mocked.timetrackerDay.mockResolvedValue(day({ day: "2026-10-23" }));
    const { container } = await renderTab();
    await vi.waitFor(() => expect(mocked.timetrackerDay).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  describe("reloading", () => {
    it("reads the day again when TimeTracker reports a change", async () => {
      await renderTab();
      await screen.findByText("Recorded");
      mocked.timetrackerDay.mockResolvedValue(day({ cards: [card({ title: "New work" })] }));
      const onChange = mocked.onActivityChanged.mock.calls[0][0];
      act(() => onChange());
      expect(await screen.findByText("New work")).toBeInTheDocument();
    });

    it("reads a change reported while hidden only once the window shows again", async () => {
      const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      try {
        await renderTab();
        await screen.findByText("Recorded");
        mocked.timetrackerDay.mockResolvedValue(day({ cards: [card({ title: "While hidden" })] }));
        const onChange = mocked.onActivityChanged.mock.calls[0][0];
        act(() => onChange());
        await act(async () => {});
        expect(screen.queryByText("While hidden")).not.toBeInTheDocument();
        visibility.mockReturnValue("visible");
        act(() => void document.dispatchEvent(new Event("visibilitychange")));
        expect(await screen.findByText("While hidden")).toBeInTheDocument();
      } finally {
        visibility.mockRestore();
      }
    });

    it("reads the day again when the window gets focus", async () => {
      await renderTab();
      await screen.findByText("Recorded");
      mocked.timetrackerDay.mockResolvedValue(day({ cards: [card({ title: "After focus" })] }));
      fireEvent.focus(window);
      expect(await screen.findByText("After focus")).toBeInTheDocument();
    });

    it("reads the day again every minute", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await renderTab();
      await screen.findByText("Recorded");
      mocked.timetrackerDay.mockResolvedValue(day({ cards: [card({ title: "A minute later" })] }));
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(await screen.findByText("A minute later")).toBeInTheDocument();
      vi.useRealTimers();
    });

    it("reads the new day when the shown day changes", async () => {
      const { rerender } = await renderTab();
      await screen.findByText("Recorded");
      mocked.timetrackerDay.mockImplementation(async (d: string) => day({ day: d, cards: [card({ title: `Work on ${d}` })] }));
      rerender(<ActivityTab hub={{ ...hub, day: "2026-10-23" }} />);
      expect(await screen.findByText("Work on 2026-10-23")).toBeInTheDocument();
      expect(mocked.timetrackerDay).toHaveBeenCalledWith("2026-10-23");
    });
  });

  it("toasts when TimeTracker's day cannot be read", async () => {
    mocked.timetrackerDay.mockRejectedValue({ kind: "io", message: "Refused", code: null });
    await renderTab();
    await vi.waitFor(() => expect(toastMessages()).toContain("Couldn't read TimeTracker's day: Refused"));
  });
});
