import { bindingOf, confirm, ConfirmHost, installPageKeys, listPageCommands, runPageCommand, setUsageRecorder, shownToasts } from "@burrow/ui";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../test/apiMock")).createApiMock() }));

import { api, DEFAULT_TEXT_SIZE, type HubView } from "../api";
import { installUsage } from "../lib/usage";
import { resetStore, useStore } from "../state/store";
import { settings } from "../test/settings";
import { installCommands, setQuickNoteLoaded, setShortcutsOpen } from "./index";
import { shortcutsOpen } from "./shortcutsSheet";

const mocked = vi.mocked(api, true);

const press = (keys: string) => userEvent.keyboard(keys);

/** A question that waits for its answer: a sheet is open over the page. */
async function openSheet() {
  render(createElement(ConfirmHost));
  act(() => void confirm({ title: "Sure?", text: "Really?", action: "Yes" }));
  await screen.findByRole("alertdialog", { name: "Sure?" });
}

const textSize = () => useStore.getState().settings?.textSize;

describe("app commands", () => {
  let removePageKeys: () => void;

  beforeEach(() => {
    vi.clearAllMocks();
    resetStore({ settings: settings({ textSize: "medium" }) });
    installCommands("main");
    removePageKeys = installPageKeys();
  });

  afterEach(() => {
    removePageKeys();
    setShortcutsOpen(false);
  });

  it("registers only the window's own commands", () => {
    expect(
      listPageCommands()
        .map((c) => c.id)
        .sort(),
    ).toEqual(["day.next", "day.previous", "day.today", "inspector.toggle", "quickNotes.present", "settings.close", "settings.search", "shortcuts.show", "sidebar.toggle", "window.close", "zoom.in", "zoom.out", "zoom.reset"]);
  });

  it.each(["app.settings", "palette.toggle", "app.background", "app.quit", "settings.toggle"])("has no %s command", (id) => {
    expect(runPageCommand(id)).toBe(false);
  });

  describe("sidebar.toggle", () => {
    it("hides and shows the sidebar", () => {
      expect(runPageCommand("sidebar.toggle")).toBe(true);
      expect(useStore.getState().uiState.sidebarHidden).toBe(true);
      runPageCommand("sidebar.toggle");
      expect(useStore.getState().uiState.sidebarHidden).toBe(false);
    });

    it("toggles on ⌘⌃S", async () => {
      await press("{Meta>}{Control>}s{/Control}{/Meta}");
      expect(useStore.getState().uiState.sidebarHidden).toBe(true);
    });

    it("does not run on its keys while a sheet is open", async () => {
      await openSheet();
      await press("{Meta>}{Control>}s{/Control}{/Meta}");
      expect(useStore.getState().uiState.sidebarHidden).toBe(false);
    });

    it("does not run in the Settings window", async () => {
      installCommands("settings");
      await press("{Meta>}{Control>}s{/Control}{/Meta}");
      expect(useStore.getState().uiState.sidebarHidden).toBe(false);
    });
  });

  describe("inspector.toggle", () => {
    it("hides and shows the inspector", () => {
      expect(runPageCommand("inspector.toggle")).toBe(true);
      expect(useStore.getState().uiState.inspectorHidden).toBe(true);
      runPageCommand("inspector.toggle");
      expect(useStore.getState().uiState.inspectorHidden).toBe(false);
    });

    it("toggles on ⌘⌃I", async () => {
      await press("{Meta>}{Control>}i{/Control}{/Meta}");
      expect(useStore.getState().uiState.inspectorHidden).toBe(true);
    });

    it("follows a rebinding from the keybindings", async () => {
      useStore.getState().applyKeybindings({ "inspector.toggle": "Mod+Shift+J" });
      installCommands("main");
      await press("{Meta>}{Control>}i{/Control}{/Meta}");
      expect(useStore.getState().uiState.inspectorHidden).toBe(false);
      await press("{Meta>}{Shift>}j{/Shift}{/Meta}");
      expect(useStore.getState().uiState.inspectorHidden).toBe(true);
    });

    it("does not toggle on its keys while a sheet is open", async () => {
      await openSheet();
      await press("{Meta>}{Control>}i{/Control}{/Meta}");
      expect(useStore.getState().uiState.inspectorHidden).toBe(false);
    });

    it("toggles once while its keys are held", () => {
      fireEvent.keyDown(document.body, { key: "i", code: "KeyI", metaKey: true, ctrlKey: true });
      fireEvent.keyDown(document.body, { key: "i", code: "KeyI", metaKey: true, ctrlKey: true, repeat: true });
      expect(useStore.getState().uiState.inspectorHidden).toBe(true);
    });
  });

  describe("a key that picks an input method's candidate", () => {
    it.each([
      ["is still composing", { isComposing: true }],
      ["ends the composition with key code 229", { keyCode: 229 }],
    ])("runs no command when it %s", (_name, init) => {
      fireEvent.keyDown(document.body, { key: "i", code: "KeyI", metaKey: true, ctrlKey: true, ...init });
      expect(useStore.getState().uiState.inspectorHidden).toBe(false);
    });
  });

  describe("a request from the native menu", () => {
    it("runs the command when no sheet is open", () => {
      runPageCommand("inspector.toggle");
      expect(useStore.getState().uiState.inspectorHidden).toBe(true);
    });

    it("waits while a sheet is open", async () => {
      await openSheet();
      expect(runPageCommand("inspector.toggle")).toBe(false);
      expect(useStore.getState().uiState.inspectorHidden).toBe(false);
    });

    it("still runs the commands a sheet allows", async () => {
      await openSheet();
      expect(runPageCommand("zoom.in")).toBe(true);
      expect(mocked.updateSettings).toHaveBeenLastCalledWith({ textSize: "large" });
    });
  });

  describe("day browsing", () => {
    const hubOf = async (patch: Partial<HubView>): Promise<HubView> => {
      const hub = { ...(await api.hubView()), ...patch };
      mocked.hubView.mockClear();
      return hub;
    };

    it("loads the previous day with a note on P", async () => {
      resetStore({ settings: settings(), hub: await hubOf({ previousDay: "2026-10-22", nextDay: "2026-10-25" }) });
      await press("p");
      expect(mocked.hubView).toHaveBeenCalledWith("2026-10-22");
    });

    it("loads the next day with a note on N", async () => {
      resetStore({ settings: settings(), hub: await hubOf({ previousDay: "2026-10-22", nextDay: "2026-10-25" }) });
      await press("n");
      expect(mocked.hubView).toHaveBeenCalledWith("2026-10-25");
    });

    it.each([
      ["p", { previousDay: null, nextDay: "2026-10-25" }],
      ["n", { previousDay: "2026-10-22", nextDay: null }],
    ])("does nothing on %s at the end of the notes", async (key, patch) => {
      resetStore({ settings: settings(), hub: await hubOf(patch) });
      await press(key);
      expect(mocked.hubView).not.toHaveBeenCalled();
      expect(useStore.getState().shownDay).toBeNull();
    });

    it("returns to today on O", async () => {
      resetStore({ settings: settings(), shownDay: "2026-10-20", hub: await hubOf({ isToday: false, day: "2026-10-20" }) });
      await press("o");
      expect(useStore.getState().shownDay).toBeNull();
      expect(mocked.hubView).toHaveBeenCalledWith(undefined);
    });

    it("does not navigate while typing in a text field", async () => {
      resetStore({ settings: settings(), hub: await hubOf({ previousDay: "2026-10-22" }) });
      const input = document.createElement("input");
      document.body.append(input);
      input.focus();
      await press("p");
      input.remove();
      expect(mocked.hubView).not.toHaveBeenCalled();
    });

    it("does not navigate while a sheet is open", async () => {
      resetStore({ settings: settings(), hub: await hubOf({ previousDay: "2026-10-22" }) });
      await openSheet();
      await press("p");
      expect(mocked.hubView).not.toHaveBeenCalled();
    });
  });

  describe("quickNotes.present", () => {
    const PRESENT_KEYS = { key: "π", code: "KeyP", metaKey: true, altKey: true, bubbles: true };
    const pressPresent = () => fireEvent.keyDown(document.body, PRESENT_KEYS);

    afterEach(() => {
      setQuickNoteLoaded(false);
      installCommands("main");
    });

    it("is bound to ⌘⌥P", () => {
      expect(bindingOf("quickNotes.present")).toBe("Mod+Alt+P");
    });

    it("asks Rust to present the note on ⌘⌥P in the quick-notes editor", () => {
      installCommands("quicknotes");
      setQuickNoteLoaded(true);
      pressPresent();
      expect(mocked.runCommand).toHaveBeenCalledWith("notes:present");
    });

    it("does nothing on ⌘⌥P while no note is loaded", () => {
      installCommands("quicknotes");
      pressPresent();
      expect(mocked.runCommand).not.toHaveBeenCalled();
    });

    it("does nothing on ⌘⌥P in the Daybook window, even with a note loaded", () => {
      setQuickNoteLoaded(true);
      pressPresent();
      expect(mocked.runCommand).not.toHaveBeenCalled();
    });

    it("toasts when Rust cannot present the note", async () => {
      installCommands("quicknotes");
      setQuickNoteLoaded(true);
      mocked.runCommand.mockRejectedValueOnce({ kind: "io", message: "No window", code: null });
      pressPresent();
      await vi.waitFor(() => expect(shownToasts().map((t) => t.message).join()).toContain("No window"));
    });
  });

  describe("window.close", () => {
    it("asks Rust to close the window on Escape", async () => {
      await press("{Escape}");
      expect(mocked.runCommand).toHaveBeenCalledWith("window:close");
    });

    it("also runs in the Settings window", async () => {
      installCommands("settings");
      await press("{Escape}");
      expect(mocked.runCommand).toHaveBeenCalledWith("window:close");
    });

    it("reports a failed close once in the Settings window, where its own Escape command takes the key", async () => {
      installCommands("settings");
      mocked.runCommand.mockRejectedValue({ kind: "io", message: "No window", code: null });
      await press("{Escape}");
      await vi.waitFor(() => expect(shownToasts().map((t) => t.message).join()).toContain("No window"));
      expect(shownToasts().filter((t) => t.message.includes("No window"))).toHaveLength(1);
    });

    it.each([
      ["an input", "input"],
      ["a text area", "textarea"],
    ])("leaves Escape to %s while typing", async (_name, tag) => {
      const field = document.createElement(tag);
      document.body.append(field);
      field.focus();
      await press("{Escape}");
      field.remove();
      expect(mocked.runCommand).not.toHaveBeenCalled();
    });

    it("leaves Escape to an open sheet", async () => {
      await openSheet();
      await press("{Escape}");
      expect(mocked.runCommand).not.toHaveBeenCalledWith("window:close");
    });

    it("toasts when Rust cannot close the window", async () => {
      mocked.runCommand.mockRejectedValueOnce({ kind: "io", message: "No window", code: null });
      await press("{Escape}");
      await vi.waitFor(() => expect(shownToasts().map((t) => t.message).join()).toContain("No window"));
    });
  });

  describe("shortcuts.show", () => {
    it("opens the shortcuts sheet on ?", async () => {
      await press("{Shift>}?{/Shift}");
      expect(shortcutsOpen()).toBe(true);
    });

    it("closes it on ? again", async () => {
      await press("{Shift>}?{/Shift}");
      await press("{Shift>}?{/Shift}");
      expect(shortcutsOpen()).toBe(false);
    });

    it("does not open over a question that waits for its answer", async () => {
      await openSheet();
      await press("{Shift>}?{/Shift}");
      expect(shortcutsOpen()).toBe(false);
    });

    it("does not open while typing in a text field", async () => {
      const input = document.createElement("input");
      document.body.append(input);
      input.focus();
      await press("{Shift>}?{/Shift}");
      input.remove();
      expect(shortcutsOpen()).toBe(false);
    });
  });

  describe("zoom", () => {
    it("saves the next larger text size on Cmd+=", async () => {
      await press("{Meta>}={/Meta}");
      expect(mocked.updateSettings).toHaveBeenLastCalledWith({ textSize: "large" });
    });

    it("saves the next smaller text size on Cmd+-", async () => {
      await press("{Meta>}-{/Meta}");
      expect(mocked.updateSettings).toHaveBeenLastCalledWith({ textSize: "small" });
    });

    it.each([
      ["zoom.in", "large"],
      ["zoom.out", "small"],
    ])("saves nothing from %s at the %s end", (id, size) => {
      resetStore({ settings: settings({ textSize: size as "large" | "small" }) });
      runPageCommand(id);
      expect(mocked.updateSettings).not.toHaveBeenCalled();
    });

    it("returns to the default size with zoom.reset", () => {
      resetStore({ settings: settings({ textSize: "large" }) });
      runPageCommand("zoom.reset");
      expect(mocked.updateSettings).toHaveBeenLastCalledWith({ textSize: DEFAULT_TEXT_SIZE });
    });

    it("has no key for zoom.reset, since Cmd+0 belongs to the native menu", () => {
      expect(bindingOf("zoom.reset")).toBeNull();
    });

    it("keeps zooming while Cmd+= is held", async () => {
      resetStore({ settings: settings({ textSize: "small" }) });
      const keys = { key: "=", code: "Equal", metaKey: true };
      fireEvent.keyDown(document.body, keys);
      await vi.waitFor(() => expect(textSize()).toBe("medium"));
      fireEvent.keyDown(document.body, { ...keys, repeat: true });
      await vi.waitFor(() => expect(textSize()).toBe("large"));
    });

    it("still zooms while a sheet is open", async () => {
      await openSheet();
      await press("{Meta>}={/Meta}");
      expect(mocked.updateSettings).toHaveBeenLastCalledWith({ textSize: "large" });
    });
  });

  describe("usage log", () => {
    beforeEach(() => installUsage());
    afterEach(() => setUsageRecorder(null));

    it("records a command run by its key as coming from the key", async () => {
      await press("{Meta>}{Control>}s{/Control}{/Meta}");
      expect(mocked.usageRecord).toHaveBeenCalledWith({ event: "command", id: "sidebar.toggle", via: "key" });
    });

    it("records a command run by id as coming from the key", () => {
      runPageCommand("inspector.toggle");
      expect(mocked.usageRecord).toHaveBeenCalledWith({ event: "command", id: "inspector.toggle", via: "key" });
    });

    it("records nothing for a command that cannot run", () => {
      runPageCommand("quickNotes.present");
      expect(mocked.usageRecord).not.toHaveBeenCalled();
    });
  });
});
