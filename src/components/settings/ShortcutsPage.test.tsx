import { ConfirmHost } from "@burrow/ui";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, type ShortcutOverview } from "../../api";
import { installCommands } from "../../commands";
import { resetStore } from "../../state/store";
import { settings } from "../../test/settings";
import { SettingsWindow } from "./SettingsWindow";

const mocked = vi.mocked(api, true);

const OVERVIEW: ShortcutOverview = {
  registered: true,
  global: [
    { action: "journal", command: "journal:open", title: "Open journal", help: "Answer today's journal.", defaultShortcut: "", refused: null },
    { action: "search", command: "search:open", title: "Search vault", help: "Find notes.", defaultShortcut: "ctrl+alt+cmd+f", refused: null },
    { action: "hub", command: "hub:open", title: "Open Daybook", help: "Show the window.", defaultShortcut: "", refused: null },
  ],
  menu: [
    { menu: "View", label: "Command palette", command: "palette:open", defaultKey: "Mod+K", key: "Mod+K" },
    { menu: "File", label: "Close window", command: "window:close", defaultKey: "Mod+W", key: "Mod+W" },
  ],
};

async function renderPage(overview: Partial<ShortcutOverview> = {}, hotkeys: Record<string, string> = {}, keybindings = {}) {
  mocked.shortcutOverview.mockResolvedValue({ ...OVERVIEW, ...overview });
  const base = settings();
  resetStore({
    settings: { ...base, hotkeys: { ...base.hotkeys, journal: "ctrl+alt+cmd+n", search: "ctrl+alt+cmd+f", hub: "", ...hotkeys } },
    keybindings,
  });
  installCommands();
  window.history.pushState({}, "", "/?page=shortcuts");
  render(
    <>
      <SettingsWindow />
      <ConfirmHost />
    </>,
  );
  await screen.findByRole("heading", { name: "In every app" });
}

const field = (title: string) => screen.getByRole("button", { name: `Record shortcut for ${title}` });
const recording = (title: string) => screen.getByRole("button", { name: `Press the new shortcut for ${title}` });
const savedHotkeys = () => mocked.updateSettings.mock.lastCall![0].hotkeys!;
const group = (title: string) => within(screen.getByRole("region", { name: title }));

describe("ShortcutsPage", () => {
  beforeEach(() => vi.clearAllMocks());

  describe("global shortcuts", () => {
    it("lists each one with its help text and key", async () => {
      await renderPage();
      expect(screen.getByText("Find notes.")).toBeInTheDocument();
      expect(field("Open journal")).toHaveTextContent("⌃⌥⌘N");
      expect(field("Search vault")).toHaveTextContent("⌃⌥⌘F");
    });

    it("shows a shortcut that is cleared as None", async () => {
      await renderPage();
      expect(field("Open Daybook")).toHaveTextContent("None");
    });

    it("saves a recorded key in Settings notation and keeps the other shortcuts", async () => {
      await renderPage();
      await userEvent.click(field("Open Daybook"));
      await userEvent.keyboard("{Meta>}{Shift>}k{/Shift}{/Meta}");
      expect(savedHotkeys()).toEqual(expect.objectContaining({ hub: "shift+cmd+k", journal: "ctrl+alt+cmd+n", search: "ctrl+alt+cmd+f" }));
      await vi.waitFor(() => expect(field("Open Daybook")).toHaveTextContent("⇧⌘K"));
    });

    it("saves an empty string when Remove clears the shortcut", async () => {
      await renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Remove shortcut for Search vault" }));
      expect(savedHotkeys().search).toBe("");
      await vi.waitFor(() => expect(field("Search vault")).toHaveTextContent("None"));
    });

    it("keeps the shortcut when Escape cancels the recording", async () => {
      await renderPage();
      await userEvent.click(field("Search vault"));
      await userEvent.keyboard("{Escape}");
      expect(mocked.updateSettings).not.toHaveBeenCalled();
      expect(field("Search vault")).toHaveTextContent("⌃⌥⌘F");
    });

    it("ignores a plain letter, which would fire while typing, and keeps recording", async () => {
      await renderPage();
      await userEvent.click(field("Search vault"));
      await userEvent.keyboard("j");
      expect(mocked.updateSettings).not.toHaveBeenCalled();
      expect(recording("Search vault")).toHaveTextContent("Press keys…");
    });

    it("accepts a function key without modifiers", async () => {
      await renderPage();
      await userEvent.click(field("Open Daybook"));
      await userEvent.keyboard("{F5}");
      expect(savedHotkeys().hub).toBe("f5");
    });

    describe("Reset", () => {
      it("shows only while the shortcut differs from its default", async () => {
        await renderPage();
        expect(screen.getByRole("button", { name: "Reset Open journal" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Reset Search vault" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Reset Open Daybook" })).not.toBeInTheDocument();
      });

      it("restores a non-empty default", async () => {
        await renderPage({}, { search: "ctrl+alt+cmd+g" });
        await userEvent.click(screen.getByRole("button", { name: "Reset Search vault" }));
        expect(savedHotkeys().search).toBe("ctrl+alt+cmd+f");
        await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Reset Search vault" })).not.toBeInTheDocument());
      });

      it("restores an empty default by clearing the shortcut", async () => {
        await renderPage();
        await userEvent.click(screen.getByRole("button", { name: "Reset Open journal" }));
        expect(savedHotkeys().journal).toBe("");
        await vi.waitFor(() => expect(field("Open journal")).toHaveTextContent("None"));
      });
    });

    describe("a key another global shortcut holds", () => {
      const recordJournalKeysOnDaybook = async () => {
        await userEvent.click(field("Open Daybook"));
        await userEvent.keyboard("{Control>}{Alt>}{Meta>}n{/Meta}{/Alt}{/Control}");
      };

      it("asks before taking it and saves nothing yet", async () => {
        await renderPage();
        await recordJournalKeysOnDaybook();
        const sheet = await screen.findByRole("alertdialog", { name: "⌃⌥⌘N is used by “Open journal”" });
        expect(within(sheet).getByRole("button", { name: "Reassign" })).toBeInTheDocument();
        expect(mocked.updateSettings).not.toHaveBeenCalled();
      });

      it("moves it to the new action and clears the old one in one save when reassigned", async () => {
        await renderPage();
        await recordJournalKeysOnDaybook();
        await userEvent.click(await screen.findByRole("button", { name: "Reassign" }));
        await vi.waitFor(() => expect(mocked.updateSettings).toHaveBeenCalledTimes(1));
        expect(savedHotkeys()).toEqual(expect.objectContaining({ hub: "ctrl+alt+cmd+n", journal: "", search: "ctrl+alt+cmd+f" }));
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      });

      it("saves nothing when cancelled", async () => {
        await renderPage();
        await recordJournalKeysOnDaybook();
        await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
        expect(mocked.updateSettings).not.toHaveBeenCalled();
        expect(field("Open journal")).toHaveTextContent("⌃⌥⌘N");
        expect(field("Open Daybook")).toHaveTextContent("None");
      });
    });

    describe("Also used by", () => {
      it("names a macOS shortcut", async () => {
        await renderPage({}, { hub: "cmd+space" });
        expect(screen.getByText("Also used by Spotlight.")).toBeInTheDocument();
        expect(screen.queryByText("Show the window.")).not.toBeInTheDocument();
      });

      it("names an app menu key", async () => {
        await renderPage({}, { hub: "cmd+k" });
        expect(screen.getByText("Also used by Command palette.")).toBeInTheDocument();
      });

      it("shows the help text without a clash", async () => {
        await renderPage();
        expect(screen.getByText("Show the window.")).toBeInTheDocument();
        expect(screen.queryByText(/Also used by/)).not.toBeInTheDocument();
      });
    });

    describe("a refused shortcut", () => {
      const withRefusal = (action: string, refused: string | null): ShortcutOverview["global"] =>
        OVERVIEW.global.map((g) => (g.action === action ? { ...g, refused } : g));

      it("shows why it could not be registered on its row", async () => {
        await renderPage({ global: withRefusal("search", "Another app holds this key.") });
        expect(screen.getByText("Another app holds this key.")).toBeInTheDocument();
        expect(screen.queryByText("Find notes.")).not.toBeInTheDocument();
      });

      it("reads the overview again after a shortcut is saved and shows the new reason", async () => {
        await renderPage();
        mocked.shortcutOverview.mockResolvedValue({ ...OVERVIEW, global: withRefusal("hub", "Taken by a made-up launcher.") });
        await userEvent.click(field("Open Daybook"));
        await userEvent.keyboard("{Meta>}{Shift>}k{/Shift}{/Meta}");
        expect(await screen.findByText("Taken by a made-up launcher.")).toBeInTheDocument();
      });

      it("keeps the rows up while the overview is read again", async () => {
        await renderPage();
        let answer!: (overview: ShortcutOverview) => void;
        mocked.shortcutOverview.mockReturnValue(new Promise<ShortcutOverview>((resolve) => (answer = resolve)));
        await userEvent.click(field("Open Daybook"));
        await userEvent.keyboard("{Meta>}{Shift>}k{/Shift}{/Meta}");
        await vi.waitFor(() => expect(field("Open Daybook")).toHaveTextContent("⇧⌘K"));
        expect(screen.getByRole("heading", { name: "In every app" })).toBeInTheDocument();
        expect(field("Search vault")).toBeInTheDocument();
        answer({ ...OVERVIEW, global: withRefusal("hub", "Taken by a made-up launcher.") });
        expect(await screen.findByText("Taken by a made-up launcher.")).toBeInTheDocument();
      });
    });

    describe("the debug note", () => {
      it("says the debug build registers none when they are not registered", async () => {
        await renderPage({ registered: false });
        expect(screen.getByText(/The debug build registers none; they take effect in the installed app\./)).toBeInTheDocument();
      });

      it("is absent when they are registered", async () => {
        await renderPage();
        expect(screen.queryByText(/The debug build registers none/)).not.toBeInTheDocument();
      });
    });
  });

  describe("the app menu's keys", () => {
    it("are listed as fixed key caps without a way to record them", async () => {
      await renderPage();
      const menu = group("In every Daybook window");
      expect(menu.getByText("Command palette")).toBeInTheDocument();
      expect(menu.getByRole("img", { name: "⌘K" })).toBeInTheDocument();
      expect(menu.getByRole("img", { name: "⌘W" })).toBeInTheDocument();
      expect(menu.queryByRole("button")).not.toBeInTheDocument();
    });

    it("are left out when the menu has none", async () => {
      await renderPage({ menu: [] });
      expect(screen.queryByRole("heading", { name: "In every Daybook window" })).not.toBeInTheDocument();
    });
  });

  describe("the windows' keys", () => {
    it("are grouped by the scope they work in, the widest first", async () => {
      await renderPage();
      const titles = screen.getAllByRole("heading").map((h) => h.textContent);
      const scoped = titles.filter((t) => t === "In every window" || t?.startsWith("In the "));
      expect(scoped[0]).toBe("In every window");
      expect(scoped.slice(1)).toEqual(expect.arrayContaining(["In the Daybook window", "In the quick notes editor", "In the Settings window"]));
      expect(group("In the Settings window").getByText("Search Settings")).toBeInTheDocument();
      expect(group("In every window").getByText("Larger text")).toBeInTheDocument();
      expect(group("In the Daybook window").getByText("Toggle sidebar")).toBeInTheDocument();
      expect(group("In the quick notes editor").getByText("Present quick note")).toBeInTheDocument();
    });

    describe("Reset", () => {
      it("shows while the key differs from its default", async () => {
        await renderPage({}, {}, { "sidebar.toggle": "Mod+Shift+J" });
        expect(screen.getByRole("button", { name: "Reset Toggle sidebar" })).toBeInTheDocument();
      });

      it("is hidden at the default key", async () => {
        await renderPage();
        expect(screen.queryByRole("button", { name: "Reset Toggle sidebar" })).not.toBeInTheDocument();
      });

      it("sends a reset edit for the command", async () => {
        await renderPage({}, {}, { "sidebar.toggle": "Mod+Shift+J" });
        await userEvent.click(screen.getByRole("button", { name: "Reset Toggle sidebar" }));
        expect(mocked.keybindingEdit).toHaveBeenLastCalledWith(expect.objectContaining({ action: "reset", command: "sidebar.toggle" }));
      });

      it("disappears after the default key is recorded again", async () => {
        await renderPage({}, {}, { "sidebar.toggle": "Mod+Shift+J" });
        await userEvent.click(field("Toggle sidebar"));
        await userEvent.keyboard("{Meta>}{Control>}s{/Control}{/Meta}");
        expect(mocked.keybindingEdit).toHaveBeenLastCalledWith(expect.objectContaining({ command: "sidebar.toggle" }));
        await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Reset Toggle sidebar" })).not.toBeInTheDocument());
      });
    });

    it("sends a set edit with the recorded key in stored notation", async () => {
      await renderPage();
      await userEvent.click(field("Toggle sidebar"));
      await userEvent.keyboard("{Meta>}{Shift>}j{/Shift}{/Meta}");
      expect(mocked.keybindingEdit).toHaveBeenLastCalledWith(expect.objectContaining({ action: "set", command: "sidebar.toggle", binding: "Mod+Shift+J" }));
    });

    it("sends a clear edit when Remove clears a key", async () => {
      await renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Remove shortcut for Toggle sidebar" }));
      expect(mocked.keybindingEdit).toHaveBeenLastCalledWith({ action: "clear", command: "sidebar.toggle" });
    });

    it("leaves the global shortcuts untouched when a window key is edited", async () => {
      await renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Remove shortcut for Toggle sidebar" }));
      expect(mocked.updateSettings).not.toHaveBeenCalled();
    });

    describe("a key another command in an overlapping scope holds", () => {
      const recordZoomInKeyOnSidebar = async () => {
        await userEvent.click(field("Toggle sidebar"));
        await userEvent.keyboard("{Meta>}={/Meta}");
      };

      it("asks before taking it and saves nothing yet", async () => {
        await renderPage();
        await recordZoomInKeyOnSidebar();
        const sheet = await screen.findByRole("alertdialog", { name: "⌘= is used by “Larger text”" });
        expect(within(sheet).getByRole("button", { name: "Reassign" })).toBeInTheDocument();
        expect(mocked.keybindingEdit).not.toHaveBeenCalled();
      });

      it("sends one set edit that takes the key from the other command when reassigned", async () => {
        await renderPage();
        await recordZoomInKeyOnSidebar();
        await userEvent.click(await screen.findByRole("button", { name: "Reassign" }));
        await vi.waitFor(() => expect(mocked.keybindingEdit).toHaveBeenCalledTimes(1));
        expect(mocked.keybindingEdit).toHaveBeenLastCalledWith({ action: "set", command: "sidebar.toggle", binding: "Mod+=", takenFrom: ["zoom.in"] });
      });

      it("saves nothing when cancelled", async () => {
        await renderPage();
        await recordZoomInKeyOnSidebar();
        await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
        expect(mocked.keybindingEdit).not.toHaveBeenCalled();
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      });
    });
  });

  describe("while recording", () => {
    it("pauses the global shortcuts and menu keys, and resumes when the recording ends", async () => {
      await renderPage();
      await userEvent.click(field("Search vault"));
      await vi.waitFor(() => expect(mocked.shortcutsPause).toHaveBeenLastCalledWith(true));
      await userEvent.keyboard("{Escape}");
      await vi.waitFor(() => expect(mocked.shortcutsPause).toHaveBeenLastCalledWith(false));
    });
  });
});
