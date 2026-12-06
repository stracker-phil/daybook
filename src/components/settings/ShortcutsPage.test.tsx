import { ConfirmHost } from "@burrow/ui";
import { fireEvent, render, screen, within } from "@testing-library/react";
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
    { action: "journal", command: "journal:open", title: "Open journal", help: "Answer today's journal.", defaultShortcut: "" },
    { action: "search", command: "search:open", title: "Search vault", help: "Find notes.", defaultShortcut: "ctrl+alt+cmd+f" },
    { action: "hub", command: "hub:open", title: "Open Daybook", help: "Show the window.", defaultShortcut: "" },
  ],
  menu: [
    { command: "palette:open", title: "Command palette", shortcut: "cmd+k" },
    { command: "window:close", title: "Close window", shortcut: "cmd+w" },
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
  render(
    <>
      <SettingsWindow request={{ id: "shortcuts" }} onOpen={() => {}} />
      <ConfirmHost />
    </>,
  );
  await screen.findByRole("heading", { name: "In every app" });
}

const field = (title: string) => screen.getByRole("button", { name: new RegExp(`shortcut for ${title}$`) });
const savedHotkeys = () => mocked.updateSettings.mock.lastCall![0].hotkeys!;
const rowOf = (title: string) => within(screen.getByText(title).closest<HTMLElement>(".settings-row")!);
const groupOf = (title: string) => within(screen.getByRole("heading", { name: title }).closest<HTMLElement>("section")!);

describe("ShortcutsPage", () => {
  beforeEach(() => vi.clearAllMocks());

  describe("global shortcuts", () => {
    it("lists each one with its help and shortcut", async () => {
      await renderPage();
      expect(screen.getByText("Find notes.")).toBeInTheDocument();
      expect(field("Open journal")).toHaveTextContent("⌃⌥⌘N");
      expect(field("Search vault")).toHaveTextContent("⌃⌥⌘F");
    });

    it("shows a cleared shortcut as unbound", async () => {
      await renderPage();
      expect(field("Open Daybook")).toHaveTextContent("unbound");
    });

    it("saves the recorded keys in Settings notation and keeps the other shortcuts", async () => {
      await renderPage();
      await userEvent.click(field("Open journal"));
      await userEvent.keyboard("{Control>}{Alt>}{Meta>}j{/Meta}{/Alt}{/Control}");
      expect(savedHotkeys()).toEqual(expect.objectContaining({ journal: "ctrl+alt+cmd+j", search: "ctrl+alt+cmd+f", hub: "" }));
      await vi.waitFor(() => expect(field("Open journal")).toHaveTextContent("⌃⌥⌘J"));
    });

    it("records a shortcut for one that was unbound", async () => {
      await renderPage();
      await userEvent.click(field("Open Daybook"));
      await userEvent.keyboard("{Meta>}{Shift>}h{/Shift}{/Meta}");
      expect(savedHotkeys().hub).toBe("shift+cmd+h");
    });

    it("clears the shortcut with Backspace by saving an empty string", async () => {
      await renderPage();
      await userEvent.click(field("Search vault"));
      await userEvent.keyboard("{Backspace}");
      expect(savedHotkeys().search).toBe("");
      await vi.waitFor(() => expect(field("Search vault")).toHaveTextContent("unbound"));
    });

    it("keeps the shortcut when Escape cancels the recording", async () => {
      await renderPage();
      await userEvent.click(field("Search vault"));
      await userEvent.keyboard("{Escape}");
      expect(mocked.updateSettings).not.toHaveBeenCalled();
      expect(field("Search vault")).toHaveTextContent("⌃⌥⌘F");
    });

    it("ignores a plain letter, which would fire while typing", async () => {
      await renderPage();
      await userEvent.click(field("Search vault"));
      await userEvent.keyboard("j");
      expect(mocked.updateSettings).not.toHaveBeenCalled();
      expect(field("Search vault")).toHaveTextContent("Press keys…");
    });

    it("accepts a function key without modifiers", async () => {
      await renderPage();
      await userEvent.click(field("Open Daybook"));
      fireEvent.keyDown(field("Open Daybook"), { key: "F5", code: "F5" });
      expect(savedHotkeys().hub).toBe("f5");
    });

    describe("reset", () => {
      it("shows Reset only while the shortcut differs from its default", async () => {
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
        await vi.waitFor(() => expect(field("Open journal")).toHaveTextContent("unbound"));
      });

      it("keeps the recorder's place while Reset is hidden", async () => {
        await renderPage();
        expect(field("Search vault").parentElement!.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Reset Search vault" })).not.toBeInTheDocument();
      });
    });

    describe("a shortcut another global action holds", () => {
      const recordJournalKeysOnDaybook = async () => {
        await userEvent.click(field("Open Daybook"));
        await userEvent.keyboard("{Control>}{Alt>}{Meta>}n{/Meta}{/Alt}{/Control}");
      };

      it("asks before taking it and saves nothing yet", async () => {
        await renderPage();
        await recordJournalKeysOnDaybook();
        const sheet = await screen.findByRole("alertdialog", { name: "⌃⌥⌘N is used by “Open journal”" });
        const reassign = within(sheet).getByRole("button", { name: "Reassign" });
        expect(reassign).toHaveClass("btn--primary");
        expect(reassign).not.toHaveClass("btn--danger");
        expect(reassign).toHaveFocus();
        expect(mocked.updateSettings).not.toHaveBeenCalled();
      });

      it("moves it to the new action and clears the old one in one save when reassigned", async () => {
        await renderPage();
        await recordJournalKeysOnDaybook();
        await userEvent.click(await screen.findByRole("button", { name: "Reassign" }));
        await vi.waitFor(() => expect(mocked.updateSettings).toHaveBeenCalled());
        expect(savedHotkeys()).toEqual(expect.objectContaining({ hub: "ctrl+alt+cmd+n", journal: "", search: "ctrl+alt+cmd+f" }));
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      });

      it("saves nothing when cancelled", async () => {
        await renderPage();
        await recordJournalKeysOnDaybook();
        await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
        expect(mocked.updateSettings).not.toHaveBeenCalled();
        expect(field("Open journal")).toHaveTextContent("⌃⌥⌘N");
        expect(field("Open Daybook")).toHaveTextContent("unbound");
      });
    });

    describe("conflicts", () => {
      it("names a macOS shortcut", async () => {
        await renderPage({}, { hub: "cmd+space" });
        expect(rowOf("Open Daybook").getByText("Also used by Spotlight.")).toBeInTheDocument();
      });

      it("names an app menu key", async () => {
        await renderPage({}, { hub: "cmd+k" });
        expect(rowOf("Open Daybook").getByText("Also used by Command palette.")).toBeInTheDocument();
      });

      it("shows the help text again without a conflict", async () => {
        await renderPage();
        expect(rowOf("Search vault").getByText("Find notes.")).toBeInTheDocument();
        expect(screen.queryByText(/Also used by/)).not.toBeInTheDocument();
      });
    });

    it("notes that the debug build registers none when they are not registered", async () => {
      await renderPage({ registered: false });
      expect(
        screen.getByText(/The debug build registers none; they take effect in the installed app\./),
      ).toBeInTheDocument();
    });

    it("has no such note when they are registered", async () => {
      await renderPage();
      expect(screen.queryByText(/The debug build registers none/)).not.toBeInTheDocument();
    });
  });

  describe("In every Daybook window", () => {
    it("lists the app menu's keys as key caps, without a way to record them", async () => {
      await renderPage();
      const group = groupOf("In every Daybook window");
      expect(group.getByText("Command palette")).toBeInTheDocument();
      expect(group.getByRole("img", { name: "⌘K" })).toBeInTheDocument();
      expect(group.getByRole("img", { name: "⌘W" })).toBeInTheDocument();
      expect(group.queryByRole("button")).not.toBeInTheDocument();
    });

    it("is left out when the menu has no keys", async () => {
      await renderPage({ menu: [] });
      expect(screen.queryByRole("heading", { name: "In every Daybook window" })).not.toBeInTheDocument();
    });
  });

  describe("shortcuts in the windows", () => {
    const search = (query: string) => userEvent.type(screen.getByRole("textbox", { name: "Search shortcuts" }), query);
    const commandField = () => screen.getByRole("button", { name: "Record shortcut for Toggle sidebar" });

    it("groups the keys by the scope they work in, the widest first", async () => {
      await renderPage();
      const titles = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
      const windowTitles = titles.filter((t) => t?.startsWith("In the ") || t === "In every window");
      expect(windowTitles).toEqual(["In every window", "In the Daybook window", "In the quick notes editor"]);
      expect(screen.queryByRole("heading", { name: "In the windows" })).not.toBeInTheDocument();
      expect(groupOf("In every window").getByText("Larger text")).toBeInTheDocument();
      expect(groupOf("In the Daybook window").getByText("Toggle sidebar")).toBeInTheDocument();
      expect(groupOf("In the quick notes editor").getByText("Present quick note")).toBeInTheDocument();
    });

    describe("Reset", () => {
      it("shows while the key differs from its default", async () => {
        await renderPage({}, {}, { "sidebar.toggle": "Mod+Shift+J" });
        await search("Toggle sidebar");
        expect(screen.getByRole("button", { name: "Reset Toggle sidebar" })).toBeInTheDocument();
      });

      it("is hidden at the default key but keeps its slot, so the recorder does not move", async () => {
        await renderPage();
        await search("Toggle sidebar");
        expect(screen.queryByRole("button", { name: "Reset Toggle sidebar" })).not.toBeInTheDocument();
        expect(commandField().parentElement!.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
      });

      it("disappears after the default key is recorded again, which drops the override", async () => {
        await renderPage({}, {}, { "sidebar.toggle": "Mod+Shift+J" });
        await search("Toggle sidebar");
        await userEvent.click(commandField());
        await userEvent.keyboard("{Meta>}{Control>}s{/Control}{/Meta}");
        expect(mocked.setKeybindings).toHaveBeenLastCalledWith({});
        await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Reset Toggle sidebar" })).not.toBeInTheDocument());
      });
    });

    describe("a key another command in an overlapping scope holds", () => {
      const recordZoomInKeyOnSidebar = async () => {
        await search("Toggle sidebar");
        await userEvent.click(commandField());
        await userEvent.keyboard("{Meta>}={/Meta}");
      };

      it("asks before taking it and saves nothing yet", async () => {
        await renderPage();
        await recordZoomInKeyOnSidebar();
        const sheet = await screen.findByRole("alertdialog", { name: "⌘= is used by “Larger text”" });
        expect(within(sheet).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
        expect(within(sheet).getByRole("button", { name: "Reassign" })).toBeInTheDocument();
        expect(mocked.setKeybindings).not.toHaveBeenCalled();
      });

      it("saves the new key and clears the other command in one call when reassigned", async () => {
        await renderPage();
        await recordZoomInKeyOnSidebar();
        await userEvent.click(await screen.findByRole("button", { name: "Reassign" }));
        await vi.waitFor(() => expect(mocked.setKeybindings).toHaveBeenCalledTimes(1));
        expect(mocked.setKeybindings).toHaveBeenLastCalledWith({ "sidebar.toggle": "Mod+=", "zoom.in": null });
      });

      it("saves nothing when cancelled", async () => {
        await renderPage();
        await recordZoomInKeyOnSidebar();
        await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
        expect(mocked.setKeybindings).not.toHaveBeenCalled();
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      });
    });

    it("records a page command's binding in page notation", async () => {
      await renderPage();
      await search("Toggle sidebar");
      await userEvent.click(commandField());
      await userEvent.keyboard("{Meta>}{Shift>}j{/Shift}{/Meta}");
      expect(mocked.setKeybindings).toHaveBeenLastCalledWith({ "sidebar.toggle": "Mod+Shift+J" });
    });

    it("removes a binding with a null override", async () => {
      await renderPage();
      await search("Toggle sidebar");
      await userEvent.click(screen.getByRole("button", { name: "Remove shortcut for Toggle sidebar" }));
      expect(mocked.setKeybindings).toHaveBeenLastCalledWith({ "sidebar.toggle": null });
    });

    it("resets an overridden binding by dropping the override", async () => {
      await renderPage({}, {}, { "sidebar.toggle": "Mod+Shift+J" });
      await search("Toggle sidebar");
      await userEvent.click(screen.getByRole("button", { name: "Reset Toggle sidebar" }));
      expect(mocked.setKeybindings).toHaveBeenLastCalledWith({});
    });
  });
});
