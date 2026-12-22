import { choosePopUp, popUpOptions, popUpValue, withMenus } from "@burrow/ui/testing";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Workflow } from "lucide-react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api } from "../../api";
import { registerSettingsPage } from "../../registry/settingsPages";
import { resetStore, useStore } from "../../state/store";
import { events } from "../../test/apiMock";
import { settings } from "../../test/settings";
import { SettingsWindow } from "./SettingsWindow";

const mocked = vi.mocked(api, true);

function renderWindow(page?: string, patch: Parameters<typeof settings>[0] = {}) {
  window.history.pushState({}, "", page ? `/?page=${page}` : "/");
  resetStore({ settings: settings(patch) });
  return render(withMenus(<SettingsWindow />));
}

/** Rust asks the open window to show a page or row. */
async function openAt(id: string) {
  await vi.waitFor(() => expect(events.listening("open_settings")).toBeGreaterThan(0));
  act(() => events.emit("open_settings", id));
}

const nav = () => screen.getByRole("navigation", { name: "Settings pages" });
const openPage = (name: string) => userEvent.click(within(nav()).getByRole("button", { name }));
const heading = (name: string) => screen.getByRole("heading", { name, level: 2 });
const searchField = () => screen.getByRole("searchbox", { name: "Search Settings" });
const navLabels = () => within(nav()).getAllByRole("button").map((b) => b.textContent?.trim());

const scrollIntoView = vi.fn();
Element.prototype.scrollIntoView = scrollIntoView;
const scrolledTo = () => (scrollIntoView.mock.contexts.at(-1) as Element | undefined)?.getAttribute("data-anchor");

describe("SettingsWindow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    registerSettingsPage({ id: "demo", group: "Demo group", label: "Demo flow", icon: Workflow, Body: () => <p>Demo body</p> });
  });

  it("renders nothing until the settings arrived", () => {
    resetStore({ settings: null });
    window.history.pushState({}, "", "/?page=connections");
    render(<SettingsWindow />);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("shows the page Rust asks for while the window is open", async () => {
    renderWindow("connections");
    await openAt("appearance");
    expect(heading("Appearance")).toBeInTheDocument();
  });

  it("opens on the page it is given", () => {
    renderWindow("appearance");
    expect(heading("Appearance")).toBeInTheDocument();
  });

  it.each([undefined, "no-such-page"])("opens on the first page, Connections, for %s", (page) => {
    renderWindow(page);
    expect(heading("Connections")).toBeInTheDocument();
  });

  it("switches the shown page from the navigation", async () => {
    renderWindow("connections");
    await openPage("Appearance");
    expect(heading("Appearance")).toBeInTheDocument();
  });

  it("shows a page registered by a module", async () => {
    renderWindow("connections");
    await openPage("Demo flow");
    expect(screen.getByText("Demo body")).toBeInTheDocument();
  });

  describe("former pages", () => {
    it.each([
      ["vault", "Connections"],
      ["calendar", "Connections"],
      ["slack", "Connections"],
      ["jira", "Connections"],
      ["timetracker", "Connections"],
      ["calls.detection", "Calls"],
      ["rail.rail-look", "Rail"],
    ])("opens %s on the %s page, scrolled to its group", (id, page) => {
      renderWindow(id);
      expect(heading(page)).toBeInTheDocument();
      expect(scrolledTo()).toBe(id);
    });

    it("marks the page holding the section as current", () => {
      renderWindow("rail.rail-look");
      expect(within(nav()).getByRole("button", { name: "Rail" })).toHaveAttribute("aria-current", "page");
    });

    it("scrolls to the section the navigation was asked for again", async () => {
      renderWindow("vault");
      await openAt("jira");
      expect(scrolledTo()).toBe("jira");
    });
  });

  describe("navigation", () => {
    it("marks the shown page as current", async () => {
      renderWindow("connections");
      await openPage("General");
      expect(within(nav()).getByRole("button", { name: "General" })).toHaveAttribute("aria-current", "page");
      expect(within(nav()).getByRole("button", { name: "Connections" })).not.toHaveAttribute("aria-current");
    });

    it("lists the 22 pages in order, plus a page a module registered", () => {
      renderWindow();
      expect(navLabels()).toEqual([
        "Connections",
        "Contexts",
        "Projects",
        "Workday",
        "Calls",
        "Absences",
        "Reminders",
        "Daily Note",
        "Routines",
        "Journal",
        "Search",
        "Tool Order",
        "Rail",
        "Links",
        "Music",
        "General",
        "Appearance",
        "Shortcuts",
        "Automation",
        "Privacy & Data",
        "Diagnostics",
        "About",
        "Demo flow",
      ]);
    });

    it("groups them under Setup, Your Day, Obsidian, Tools and System, in that order, and a module's group last", () => {
      renderWindow();
      const text = nav().textContent.replace(/\s+/g, "");
      expect(text).toBe(
        "SetupConnectionsContextsProjectsYourDayWorkdayCallsAbsencesRemindersObsidianDailyNoteRoutinesJournalSearchToolsToolOrderRailLinksMusicSystemGeneralAppearanceShortcutsAutomationPrivacy&DataDiagnosticsAboutDemogroupDemoflow",
      );
    });

    describe("search", () => {
      it("lists a matching row under its page", async () => {
        renderWindow();
        await userEvent.type(searchField(), "jira");
        const hit = within(nav()).getByRole("button", { name: "Jira, Connections" });
        expect(hit).toHaveTextContent("Connections");
        expect(hit).toHaveTextContent("Jira");
      });

      it("opens the page scrolled to the row when its hit is clicked, and washes the row", async () => {
        renderWindow("general");
        await userEvent.type(searchField(), "jira");
        await userEvent.click(within(nav()).getByRole("button", { name: "Jira, Connections" }));
        expect(heading("Connections")).toBeInTheDocument();
        expect(scrolledTo()).toBe("jira");
        expect(document.querySelector('[data-anchor="jira"]')).toHaveAttribute("data-found");
      });

      it("ranks labels that start with the query first, ignoring case", async () => {
        renderWindow();
        await userEvent.type(searchField(), "REMIND");
        expect(navLabels().slice(0, 2)).toEqual(["WorkdayReminder", "Reminders"]);
      });

      it("finds the pages of a nav group by its name", async () => {
        renderWindow();
        await userEvent.type(searchField(), "system");
        expect(navLabels()).toEqual(expect.arrayContaining(["General", "Appearance", "Shortcuts", "Automation", "Privacy & Data", "Diagnostics", "About"]));
      });

      it.each([
        ["log folder", "Logs, About"],
        ["startup", "Launch at login, General"],
      ])("finds the row for the keyword %s", async (query, hit) => {
        renderWindow();
        await userEvent.type(searchField(), query);
        expect(within(nav()).getByRole("button", { name: hit })).toBeInTheDocument();
      });

      it("no longer finds the About page's Data row by config", async () => {
        renderWindow();
        await userEvent.type(searchField(), "config");
        expect(within(nav()).queryByRole("button", { name: "Data, About" })).not.toBeInTheDocument();
      });

      it("says No Results when nothing matches", async () => {
        renderWindow();
        await userEvent.type(searchField(), "zzzzz");
        expect(screen.getByText("No Results")).toBeInTheDocument();
        expect(within(nav()).queryAllByRole("button")).toHaveLength(0);
      });

      it("opens the first hit on Enter", async () => {
        renderWindow("general");
        await userEvent.type(searchField(), "jira{Enter}");
        expect(heading("Connections")).toBeInTheDocument();
        expect(scrolledTo()).toBe("jira");
      });

      it("opens nothing on the Enter that confirms an input method's text", async () => {
        renderWindow("general");
        await userEvent.type(searchField(), "jira");
        fireEvent.keyDown(searchField(), { key: "Enter", isComposing: true });
        expect(heading("General")).toBeInTheDocument();
      });

      it("opens nothing on Enter without a hit", async () => {
        renderWindow("general");
        await userEvent.type(searchField(), "zzzzz{Enter}");
        expect(heading("General")).toBeInTheDocument();
      });

      it("clears the search on the first Escape", async () => {
        renderWindow();
        await userEvent.type(searchField(), "jira{Escape}");
        expect(searchField()).toHaveValue("");
        expect(navLabels()).toContain("Connections");
      });

      it("focuses the search field when Search (⌘F) reaches the window", async () => {
        renderWindow();
        await vi.waitFor(() => expect(events.listening("settings_find")).toBeGreaterThan(0));
        events.emit("settings_find", undefined);
        expect(searchField()).toHaveFocus();
      });
    });

    it("lists a page registered after the window opened", () => {
      renderWindow("connections");
      act(() => registerSettingsPage({ id: "late", group: "Demo group", label: "Late flow", icon: Workflow, Body: () => <p>Late body</p> }));
      expect(navLabels()).toContain("Late flow");
    });

    it("marks each page button for Stage as settings-nav:<page>", async () => {
      renderWindow("connections");
      await vi.waitFor(() => expect(within(nav()).getByRole("button", { name: "Appearance" })).toHaveAttribute("data-stage", "settings-nav:appearance"));
      expect(within(nav()).getByRole("button", { name: "Demo flow" })).toHaveAttribute("data-stage", "settings-nav:demo");
    });
  });

  describe("asking for the same row again", () => {
    it("washes the row again for a new request", async () => {
      renderWindow("jira");
      const row = () => document.querySelector('[data-anchor="jira"]');
      expect(row()).toHaveAttribute("data-found");
      row()?.removeAttribute("data-found");
      await openAt("jira");
      expect(row()).toHaveAttribute("data-found");
    });

    it("does not wash it again when the same request renders again", () => {
      const { rerender } = renderWindow("jira");
      document.querySelector('[data-anchor="jira"]')?.removeAttribute("data-found");
      rerender(withMenus(<SettingsWindow />));
      expect(document.querySelector('[data-anchor="jira"]')).not.toHaveAttribute("data-found");
    });
  });

  describe("page body", () => {
    it("is marked for Stage as settings:<page>", () => {
      renderWindow("appearance");
      expect(document.querySelector('[data-stage="settings:appearance"]')).toBeInTheDocument();
    });
  });

  describe("Appearance", () => {
    const schemes = (name: string) => within(screen.getByRole("radiogroup", { name }));
    const renderAppearance = (patch: Parameters<typeof settings>[0] = {}) => renderWindow("appearance", patch);

    it("has no Mode switcher", () => {
      renderAppearance();
      expect(screen.queryByRole("radiogroup", { name: "Mode" })).not.toBeInTheDocument();
      expect(screen.queryByRole("group", { name: "Mode" })).not.toBeInTheDocument();
    });

    it.each(["Light mode scheme", "Dark mode scheme"])("offers %s as Default, Light and Dark", (name) => {
      renderAppearance();
      expect(schemes(name).getAllByRole("radio").map((b) => b.textContent)).toEqual(["Default", "Light", "Dark"]);
    });

    it("checks the saved scheme in each group", () => {
      renderAppearance({ lightScheme: "light", darkScheme: "default" });
      expect(schemes("Light mode scheme").getByRole("radio", { name: "Light" })).toHaveAttribute("aria-checked", "true");
      expect(schemes("Light mode scheme").getByRole("radio", { name: "Default" })).toHaveAttribute("aria-checked", "false");
      expect(schemes("Dark mode scheme").getByRole("radio", { name: "Default" })).toHaveAttribute("aria-checked", "true");
      expect(schemes("Dark mode scheme").getByRole("radio", { name: "Light" })).toHaveAttribute("aria-checked", "false");
    });

    it("saves the clicked tile as the light scheme and sends nothing else", async () => {
      renderAppearance({ lightScheme: "default", darkScheme: "dark" });
      await userEvent.click(schemes("Light mode scheme").getByRole("radio", { name: "Dark" }));
      expect(mocked.updateSettings).toHaveBeenLastCalledWith({ lightScheme: "dark" });
    });

    it("saves the clicked tile as the dark scheme and sends nothing else", async () => {
      renderAppearance({ lightScheme: "default", darkScheme: "dark" });
      await userEvent.click(schemes("Dark mode scheme").getByRole("radio", { name: "Light" }));
      expect(mocked.updateSettings).toHaveBeenLastCalledWith({ darkScheme: "light" });
    });

    it("keeps both schemes when the light and the dark one are changed in quick succession", async () => {
      renderAppearance({ lightScheme: "default", darkScheme: "default" });
      await userEvent.click(schemes("Light mode scheme").getByRole("radio", { name: "Dark" }));
      await userEvent.click(schemes("Dark mode scheme").getByRole("radio", { name: "Light" }));
      await vi.waitFor(() => expect(useStore.getState().settings).toEqual(expect.objectContaining({ lightScheme: "dark", darkScheme: "light" })));
    });

    describe("Text size", () => {
      const sizes = () => schemes("Text size");

      it("offers Small, Medium and Large", () => {
        renderAppearance();
        expect(sizes().getAllByRole("radio").map((b) => b.textContent)).toEqual(["Small", "Medium", "Large"]);
      });

      it("checks the saved size", () => {
        renderAppearance({ textSize: "large" });
        expect(sizes().getByRole("radio", { name: "Large" })).toBeChecked();
        expect(sizes().getByRole("radio", { name: "Medium" })).not.toBeChecked();
      });

      it("saves the clicked size", async () => {
        renderAppearance();
        await userEvent.click(sizes().getByRole("radio", { name: "Small" }));
        expect(mocked.updateSettings).toHaveBeenLastCalledWith({ textSize: "small" });
      });

      it("shows no pixel sizes", () => {
        renderAppearance();
        expect(document.body.textContent).not.toMatch(/\d\s*px|\bpx\b/i);
      });
    });

    describe("Day timeline", () => {
      const hourLabel = (hour: number) => new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(2000, 0, 1, hour));

      it("shows the saved first and last hour", () => {
        renderAppearance({ timeline: { firstHour: 7, lastHour: 22 } });
        expect(popUpValue("Starts at")).toBe(hourLabel(7));
        expect(popUpValue("Ends at")).toBe(hourLabel(22));
      });

      it("offers only hours before the end to start at and only hours after the start to end at", async () => {
        renderAppearance({ timeline: { firstHour: 20, lastHour: 23 } });
        const starts = await popUpOptions("Starts at");
        expect(starts[0]).toBe(hourLabel(0));
        expect(starts.at(-1)).toBe(hourLabel(22));
        const ends = await popUpOptions("Ends at");
        expect(ends[0]).toBe(hourLabel(21));
        expect(ends.at(-1)).toBe("Midnight");
      });

      it("labels hour 24 as Midnight so it differs from hour 0", async () => {
        renderAppearance({ timeline: { firstHour: 0, lastHour: 24 } });
        expect(popUpValue("Ends at")).toBe("Midnight");
        const starts = await popUpOptions("Starts at");
        expect(starts[0]).toBe(hourLabel(0));
        expect(starts[0]).not.toBe("Midnight");
        const ends = await popUpOptions("Ends at");
        expect(ends.at(-1)).toBe("Midnight");
      });

      it("saves the chosen start and keeps the end", async () => {
        renderAppearance({ timeline: { firstHour: 0, lastHour: 24 } });
        await choosePopUp("Starts at", hourLabel(8));
        expect(mocked.updateSettings).toHaveBeenLastCalledWith({ timeline: { firstHour: 8, lastHour: 24 } });
      });

      it("saves the chosen end and keeps the start", async () => {
        renderAppearance({ timeline: { firstHour: 6, lastHour: 24 } });
        await choosePopUp("Ends at", hourLabel(20));
        expect(mocked.updateSettings).toHaveBeenLastCalledWith({ timeline: { firstHour: 6, lastHour: 20 } });
      });
    });

    it("saves the accent of the swatch clicked in the Accent radiogroup", async () => {
      renderAppearance();
      await userEvent.click(schemes("Accent").getByRole("radio", { name: "Teal" }));
      expect(mocked.updateSettings).toHaveBeenLastCalledWith({ accent: "teal" });
    });

    it("saves the system accent when the System swatch is clicked", async () => {
      renderAppearance({ accent: "teal" });
      await userEvent.click(schemes("Accent").getByRole("radio", { name: "System" }));
      expect(mocked.updateSettings).toHaveBeenLastCalledWith({ accent: "system" });
    });

    it("checks the current accent in the Accent radiogroup", () => {
      renderAppearance({ accent: "system" });
      expect(schemes("Accent").getByRole("radio", { name: "System" })).toHaveAttribute("aria-checked", "true");
      expect(schemes("Accent").getByRole("radio", { name: "Orange" })).toHaveAttribute("aria-checked", "false");
    });
  });

  describe("General", () => {
    it("installs launch at login when the switch is turned on", async () => {
      renderWindow("general");
      await userEvent.click(screen.getByRole("switch", { name: "Launch at login" }));
      expect(mocked.autostartSet).toHaveBeenLastCalledWith(true);
      await vi.waitFor(() => expect(screen.getByRole("switch", { name: "Launch at login" })).toBeChecked());
    });

    it("shows the launch at login switch on when the LaunchAgent is installed", async () => {
      mocked.autostartStatus.mockResolvedValueOnce(true);
      renderWindow("general");
      await vi.waitFor(() => expect(screen.getByRole("switch", { name: "Launch at login" })).toBeChecked());
    });

    it("has no Accessibility row", () => {
      renderWindow("general");
      expect(screen.queryByText("Accessibility")).not.toBeInTheDocument();
    });
  });
});
