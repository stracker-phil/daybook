import { WindowRoot } from "@burrow/ui";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./api", async (orig) => ({ ...(await orig<object>()), api: (await import("./test/apiMock")).createApiMock() }));

import App from "./App";
import { api, EMPTY_UI_STATE, type HubView } from "./api";
import { reportUncaught } from "./state/requests";
import { resetStore, useStore } from "./state/store";
import { events, type EventPayloads } from "./test/apiMock";
import { settings } from "./test/settings";

const mocked = vi.mocked(api, true);

const hub = (patch: Partial<HubView> = {}): HubView => ({
  day: "2026-10-24",
  isToday: true,
  weekday: "Saturday",
  date: "24 October 2026",
  title: "Good morning",
  previousDay: null,
  nextDay: null,
  tools: [],
  status: null,
  slack: null,
  reminder: null,
  focus: null,
  journal: [],
  routines: [],
  notes: [],
  focusShortcut: null,
  settingsShortcut: "cmd+,",
  notesShortcut: null,
  todos: [],
  events: { timeline: { hours: [], workHours: null, fullDay: [], blocks: [], now: null }, rows: [] },
  timetracker: { command: "timetracker:show", label: "Open in TimeTracker" },
  activityTab: false,
  ...patch,
});

/** Renders the app inside the window root, as `main.tsx` does. */
function renderInRoot() {
  render(
    <WindowRoot onError={reportUncaught}>
      <App />
    </WindowRoot>,
  );
}

/** Renders the app and waits until the settings arrived and the commands are installed. */
async function renderApp(patch: Parameters<typeof resetStore>[0] = {}) {
  resetStore(patch);
  renderInRoot();
  await vi.waitFor(() => expect(useStore.getState().settings).not.toBeNull());
  await screen.findByRole("main");
  await vi.waitFor(() => expect(mocked.launchListen).toHaveBeenCalled());
}

/** Fires a backend event once the app listens to it, as Rust would. */
async function emit<E extends keyof EventPayloads>(event: E, payload: EventPayloads[E]) {
  await vi.waitFor(() => expect(events.listening(event)).toBeGreaterThan(0));
  events.emit(event, payload);
}

const sidebar = () => screen.queryByRole("complementary", { name: "Sidebar" });
const inspector = () => screen.queryByRole("complementary", { name: "Inspector" });
const TOGGLE_SIDEBAR = "{Meta>}{Control>}s{/Control}{/Meta}";
const TOGGLE_INSPECTOR = "{Meta>}{Control>}i{/Control}{/Meta}";

describe("App", () => {
  beforeEach(() => vi.clearAllMocks());

  describe("shell", () => {
    it("shows the sidebar, the board and the inspector", async () => {
      await renderApp();
      expect(sidebar()).toBeInTheDocument();
      expect(screen.getByRole("main")).toBeInTheDocument();
      expect(inspector()).toBeInTheDocument();
    });

    it("does not show the app name in the sidebar", async () => {
      await renderApp();
      expect(within(sidebar()!).queryByText("Daybook")).not.toBeInTheDocument();
    });

    it("shows no dialog on start", async () => {
      await renderApp();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("shows a toast for an error launch event", async () => {
      await renderApp();
      await emit("launch", { type: "error", message: "Could not open the link" });
      expect(await screen.findByRole("alert")).toHaveTextContent("Could not open the link");
    });

    it("shows an info toast for a notice launch event", async () => {
      await renderApp();
      await emit("launch", { type: "notice", message: "Opened the settings" });
      const message = await screen.findByText("Opened the settings");
      expect(message.closest('[role="status"]')).not.toBeNull();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("shows a toast when the launch events cannot be read", async () => {
      mocked.launchListen.mockRejectedValueOnce({ kind: "io", message: "Channel closed", code: null });
      await renderApp();
      expect(await screen.findByRole("alert")).toHaveTextContent("Launch request failed: Channel closed");
    });

    it("handles a launch event that arrives before the settings load exactly once", async () => {
      let release: (value: ReturnType<typeof settings>) => void = () => {};
      mocked.getSettings.mockReturnValueOnce(new Promise((resolve) => (release = resolve)));
      resetStore();
      renderInRoot();
      await emit("launch", { type: "notice", message: "Opened the settings" });
      await screen.findByText("Opened the settings");
      expect(mocked.launchListen).not.toHaveBeenCalled();
      release(settings());
      await vi.waitFor(() => expect(mocked.launchListen).toHaveBeenCalled());
      await screen.findByRole("main");
      expect(screen.getAllByText("Opened the settings")).toHaveLength(1);
    });
  });

  describe("hub", () => {
    it("shows the day and the tools Rust sends", async () => {
      mocked.hubView.mockResolvedValueOnce(
        hub({ tools: [{ kind: "tool", id: "search", title: "Search vault", command: "search:open", shortcut: "ctrl+alt+cmd+f", detail: null, accent: false, enabled: true }] }),
      );
      await renderApp();
      expect(await screen.findByRole("heading", { name: "Saturday" })).toBeInTheDocument();
      expect(within(screen.getByRole("navigation", { name: "Tools" })).getByRole("button", { name: /Search vault/ })).toBeInTheDocument();
    });

    it("titles the board with the greeting", async () => {
      await renderApp();
      expect(await screen.findByText("Good morning")).toBeInTheDocument();
    });

    it.each<[keyof EventPayloads]>([
      ["context_changed"],
      ["note_changed"],
      ["routines_changed"],
      ["calendar_changed"],
      ["call_changed"],
      ["slack_changed"],
      ["window_opened"],
      ["timer_changed"],
      ["music_changed"],
    ])("reloads the hub on %s", async (event) => {
      await renderApp();
      await screen.findByText("Good morning");
      mocked.hubView.mockResolvedValueOnce(hub({ title: "Good evening" }));
      await emit(event, undefined as never);
      expect(await screen.findByText("Good evening")).toBeInTheDocument();
    });

    it("shows the new status row when Rust announces a status change", async () => {
      const statusRow = (title: string, status: "working" | "break"): HubView =>
        hub({ status, tools: [{ kind: "tool", id: "status", title, command: "status:toggle", shortcut: null, detail: "12:05", accent: false, enabled: true }] });
      mocked.hubView.mockResolvedValueOnce(hub({ tools: [statusRow("No status yet", "working").tools[0]] }));
      await renderApp();
      const tools = () => within(screen.getByRole("navigation", { name: "Tools" }));
      await tools().findByRole("button", { name: /No status yet/ });
      mocked.hubView.mockResolvedValueOnce(statusRow("Taking a break", "break"));
      await emit("status_changed", { previous: "working", next: "break", first: false, since: "12:05", message: "", endOfDay: null, messageSent: false, byActivity: false });
      expect(await tools().findByRole("button", { name: /Taking a break/ })).toBeInTheDocument();
    });

    it("reloads the hub when the settings change", async () => {
      await renderApp();
      await screen.findByText("Good morning");
      mocked.hubView.mockResolvedValueOnce(hub({ title: "Good evening" }));
      await emit("settings_changed",settings({ accent: "blue" }));
      expect(await screen.findByText("Good evening")).toBeInTheDocument();
    });

    describe("while the window is hidden", () => {
      let visibility: { mockReturnValue: (state: "visible" | "hidden") => unknown; mockRestore: () => void } | undefined;
      const setVisibility = (state: "visible" | "hidden") => {
        visibility ??= vi.spyOn(document, "visibilityState", "get");
        visibility.mockReturnValue(state);
        document.dispatchEvent(new Event("visibilitychange"));
      };
      afterEach(() => {
        visibility?.mockRestore();
        visibility = undefined;
      });

      it("does not read the hub on a backend event", async () => {
        await renderApp();
        await screen.findByText("Good morning");
        setVisibility("hidden");
        mocked.hubView.mockClear();
        await emit("status_changed", { previous: "working", next: "break", first: false, since: "12:05", message: "", endOfDay: null, messageSent: false, byActivity: false });
        expect(mocked.hubView).not.toHaveBeenCalled();
      });

      it("reads the hub when the window shows again", async () => {
        await renderApp();
        await screen.findByText("Good morning");
        setVisibility("hidden");
        mocked.hubView.mockResolvedValueOnce(hub({ title: "Good evening" }));
        setVisibility("visible");
        expect(await screen.findByText("Good evening")).toBeInTheDocument();
      });
    });

    it("reloads the hub every minute", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        await renderApp();
        await screen.findByText("Good morning");
        mocked.hubView.mockResolvedValueOnce(hub({ title: "Good evening" }));
        await vi.advanceTimersByTimeAsync(60_000);
        expect(await screen.findByText("Good evening")).toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("sidebar", () => {
    it("hides with ⌘⌃S and returns with the same keys", async () => {
      await renderApp();
      await userEvent.keyboard(TOGGLE_SIDEBAR);
      expect(sidebar()).not.toBeInTheDocument();
      await userEvent.keyboard(TOGGLE_SIDEBAR);
      expect(sidebar()).toBeInTheDocument();
    });

    it("keeps the board while the sidebar is hidden", async () => {
      await renderApp();
      await userEvent.keyboard(TOGGLE_SIDEBAR);
      expect(screen.getByRole("main")).toBeInTheDocument();
    });

    it("starts hidden when the saved layout says so", async () => {
      mocked.getUiState.mockResolvedValueOnce({ ...EMPTY_UI_STATE, sidebarHidden: true });
      await renderApp();
      await vi.waitFor(() => expect(sidebar()).not.toBeInTheDocument());
    });
  });

  describe("inspector", () => {
    it("hides with ⌘⌃I and returns with the same keys", async () => {
      await renderApp();
      await userEvent.keyboard(TOGGLE_INSPECTOR);
      expect(inspector()).not.toBeInTheDocument();
      await userEvent.keyboard(TOGGLE_INSPECTOR);
      expect(inspector()).toBeInTheDocument();
    });

    it("hides and shows with the toolbar button, which names the next action", async () => {
      await renderApp();
      await userEvent.click(screen.getByRole("button", { name: "Hide Inspector" }));
      expect(inspector()).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Show Inspector" }));
      expect(inspector()).toBeInTheDocument();
    });

    it("starts hidden when the saved layout says so", async () => {
      mocked.getUiState.mockResolvedValueOnce({ ...EMPTY_UI_STATE, inspectorHidden: true });
      await renderApp();
      await vi.waitFor(() => expect(inspector()).not.toBeInTheDocument());
      expect(screen.getByRole("button", { name: "Show Inspector" })).toHaveAttribute("aria-pressed", "false");
    });

    it("keeps the board while the inspector is hidden", async () => {
      await renderApp();
      await userEvent.keyboard(TOGGLE_INSPECTOR);
      expect(screen.getByRole("main")).toBeInTheDocument();
    });

    it("toggles when Rust announces toggle_inspector", async () => {
      await renderApp();
      await emit("toggle_inspector", undefined);
      expect(inspector()).not.toBeInTheDocument();
      await emit("toggle_inspector", undefined);
      expect(inspector()).toBeInTheDocument();
    });

    it("ignores the native menu's toggle while the shortcuts dialog is open", async () => {
      await renderApp();
      await userEvent.keyboard("{Shift>}?{/Shift}");
      await screen.findByRole("dialog", { name: "Keyboard shortcuts" });
      await emit("toggle_inspector", undefined);
      expect(inspector()).toBeInTheDocument();
    });

    it("ignores the native menu's toggle while a question waits for its answer", async () => {
      await renderApp();
      await emit("link_question",{ id: "link-8", title: "Archive the Garden note?", text: "The link asks to archive Garden plans.", action: "Archive" });
      await screen.findByRole("alertdialog", { name: "Archive the Garden note?" });
      await emit("toggle_inspector", undefined);
      expect(inspector()).toBeInTheDocument();
    });

    it("toggles from the native menu again once the question is answered", async () => {
      await renderApp();
      await emit("link_question",{ id: "link-9", title: "Archive the Garden note?", text: "The link asks to archive Garden plans.", action: "Archive" });
      await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
      await vi.waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      await emit("toggle_inspector", undefined);
      expect(inspector()).not.toBeInTheDocument();
    });

    it("opens a hidden inspector on the Activity tab when Rust announces show_activity_tab", async () => {
      mocked.hubView.mockResolvedValueOnce(hub({ activityTab: true }));
      mocked.getUiState.mockResolvedValueOnce({ ...EMPTY_UI_STATE, inspectorHidden: true });
      await renderApp();
      await vi.waitFor(() => expect(inspector()).not.toBeInTheDocument());
      await emit("show_activity_tab", undefined);
      expect(inspector()).toBeInTheDocument();
      expect(within(inspector()!).getByRole("radio", { name: "Activity" })).toBeChecked();
    });

    it("answers to the new key when the keybindings change", async () => {
      await renderApp();
      await emit("keybindings_changed",{ "inspector.toggle": "Mod+Shift+J" });
      await userEvent.keyboard(TOGGLE_INSPECTOR);
      expect(inspector()).toBeInTheDocument();
      await userEvent.keyboard("{Meta>}{Shift>}j{/Shift}{/Meta}");
      expect(inspector()).not.toBeInTheDocument();
    });
  });

  describe("closing the window", () => {
    it("asks Rust to close the window on Escape", async () => {
      await renderApp();
      await userEvent.keyboard("{Escape}");
      expect(mocked.runCommand).toHaveBeenCalledWith("window:close");
    });

    it("leaves Escape to a focused text input", async () => {
      await renderApp();
      const input = document.createElement("input");
      document.body.append(input);
      input.focus();
      await userEvent.keyboard("{Escape}");
      input.remove();
      expect(mocked.runCommand).not.toHaveBeenCalledWith("window:close");
    });
  });

  describe("settings", () => {
    it("does not open with ⌘, in the window; the native menu owns that key", async () => {
      await renderApp();
      await userEvent.keyboard("{Meta>},{/Meta}");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("asks Rust to open Settings from the gear in the sidebar", async () => {
      await renderApp();
      await userEvent.click(within(sidebar()!).getByRole("button", { name: "Settings" }));
      expect(mocked.runCommand).toHaveBeenCalledWith("app:settings");
    });
  });

  describe("tooltips naming keys", () => {
    it("names the app menu's key on the Settings gear", async () => {
      mocked.shortcutOverview.mockResolvedValueOnce({ registered: true, global: [], menu: [{ menu: "Daybook", label: "Settings", command: "app:settings", defaultKey: "cmd+,", key: "cmd+," }] });
      await renderApp();
      await userEvent.hover(within(sidebar()!).getByRole("button", { name: "Settings" }));
      expect(await screen.findByRole("tooltip")).toHaveTextContent("Settings (⌘,)");
    });

    it("names no key on the Settings gear when the menu has none", async () => {
      await renderApp();
      await userEvent.hover(within(sidebar()!).getByRole("button", { name: "Settings" }));
      expect(await screen.findByRole("tooltip")).toHaveTextContent(/^Settings$/);
    });

    it("names the inspector's key on its toolbar button", async () => {
      await renderApp();
      await userEvent.hover(screen.getByRole("button", { name: "Hide Inspector" }));
      expect(await screen.findByRole("tooltip")).toHaveTextContent("Hide Inspector (⌃⌘I)");
    });
  });

  describe("backend settings", () => {
    it("uses the settings the backend announces as saved", async () => {
      await renderApp();
      await emit("settings_changed",settings({ accent: "blue", textSize: "large" }));
      expect(useStore.getState().settings).toMatchObject({ accent: "blue", textSize: "large" });
    });
  });

  describe("shortcuts dialog", () => {
    it("opens with ? and closes with it again", async () => {
      await renderApp();
      await userEvent.keyboard("{Shift>}?{/Shift}");
      expect(await screen.findByRole("dialog", { name: "Keyboard shortcuts" })).toBeInTheDocument();
      await userEvent.keyboard("{Shift>}?{/Shift}");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  describe("link questions", () => {
    const question = { id: "link-7", title: "Archive the Garden note?", text: "The link asks to archive Garden plans.", action: "Archive" };

    it("asks the owner with the title, text and action Rust sends", async () => {
      await renderApp();
      await emit("link_question",question);
      const sheet = await screen.findByRole("alertdialog", { name: "Archive the Garden note?" });
      expect(sheet).toHaveTextContent("The link asks to archive Garden plans.");
      expect(within(sheet).getByRole("button", { name: "Archive" })).toBeInTheDocument();
    });

    it("answers true when the owner presses the action", async () => {
      await renderApp();
      await emit("link_question",question);
      await userEvent.click(await screen.findByRole("button", { name: "Archive" }));
      await vi.waitFor(() => expect(mocked.linkAnswer).toHaveBeenCalledWith("link-7", true));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("answers false when the owner cancels", async () => {
      await renderApp();
      await emit("link_question",question);
      await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
      await vi.waitFor(() => expect(mocked.linkAnswer).toHaveBeenCalledWith("link-7", false));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });

    it("shows the error's message in a toast when the answer is rejected", async () => {
      mocked.linkAnswer.mockRejectedValueOnce({ kind: "io", message: "Note is locked", code: null });
      await renderApp();
      await emit("link_question",question);
      await userEvent.click(await screen.findByRole("button", { name: "Archive" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't answer the link: Note is locked");
    });

    it("stays open and unanswered when the scrim is pressed", async () => {
      await renderApp();
      await emit("link_question",question);
      const sheet = await screen.findByRole("alertdialog", { name: "Archive the Garden note?" });
      await userEvent.click(sheet.parentElement!);
      expect(screen.getByRole("alertdialog", { name: "Archive the Garden note?" })).toBeInTheDocument();
      expect(mocked.linkAnswer).not.toHaveBeenCalled();
    });

    it("starts with focus on the primary action button", async () => {
      await renderApp();
      await emit("link_question",question);
      const button = await screen.findByRole("button", { name: "Archive" });
      expect(button).toHaveFocus();
      expect(button).toHaveClass("btn--primary");
    });

    it("carries the stage marker of the link question", async () => {
      await renderApp();
      await emit("link_question",question);
      const sheet = await screen.findByRole("alertdialog", { name: "Archive the Garden note?" });
      expect(sheet).toHaveAttribute("data-stage", "sheet:link-question");
    });
  });

  describe("uncaught errors", () => {
    it("shows an uncaught window error as a toast with its message", async () => {
      await renderApp();
      act(() => void window.dispatchEvent(new ErrorEvent("error", { message: "Boom in a handler" })));
      expect(await screen.findByRole("alert")).toHaveTextContent(/Something went wrong.*Boom in a handler/);
    });

    it("shows an unhandled rejection as a toast with its message", async () => {
      await renderApp();
      const event = new Event("unhandledrejection") as Event & { reason: unknown };
      event.reason = { kind: "io", message: "Vault went away", code: null };
      act(() => void window.dispatchEvent(event));
      expect(await screen.findByRole("alert")).toHaveTextContent(/Something went wrong.*Vault went away/);
    });
  });

  describe("command palette", () => {
    it("does not open in the window with ⌘K; it is an overlay window now", async () => {
      await renderApp();
      await userEvent.keyboard("{Meta>}k{/Meta}");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});
