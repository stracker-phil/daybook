import { choosePopUp, withMenus } from "@burrow/ui/testing";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, type EndOfDay, type Settings } from "../../api";
import { resetStore } from "../../state/store";
import { settings } from "../../test/settings";
import { SettingsWindow } from "./SettingsWindow";

const mocked = vi.mocked(api, true);

function renderPage(patch: Partial<Settings> = {}) {
  resetStore({ settings: settings(patch) });
  window.history.pushState({}, "", "/?page=workday");
  render(withMenus(<SettingsWindow />));
}

const lastSaved = () => mocked.updateSettings.mock.lastCall![0] as Settings;
const field = (name: string) => screen.getByRole("textbox", { name });
const blockElement = (switchName: string) => screen.getByRole("switch", { name: switchName }).closest(".lead-block") as HTMLElement;
const blockOf = (switchName: string) => within(blockElement(switchName));
const message = (status: string) => blockOf(status).getByRole("textbox", { name: "Channel message" });

const STATUS_BLOCKS = [
  ["Working and present", "working"],
  ["Taking a break", "break"],
  ["Done for today", "off"],
] as const;

async function replace(input: HTMLElement, text: string) {
  await userEvent.clear(input);
  if (text) await userEvent.type(input, text);
}

describe("WorkdayPage", () => {
  beforeEach(() => vi.clearAllMocks());

  describe("status workflows", () => {
    it("shows each status switch from the saved workflows", () => {
      const base = settings();
      renderPage({ slack: { ...base.slack, manualWorkflows: { working: true, break: false, off: true } } });
      expect(screen.getByRole("switch", { name: "Working and present" })).toBeChecked();
      expect(screen.getByRole("switch", { name: "Taking a break" })).not.toBeChecked();
      expect(screen.getByRole("switch", { name: "Done for today" })).toBeChecked();
    });

    it.each([
      ["Working and present", { working: false, break: true, off: true }],
      ["Taking a break", { working: true, break: false, off: true }],
      ["Done for today", { working: true, break: true, off: false }],
    ])("saves %s switched off on that status only", async (label, expected) => {
      renderPage();
      await userEvent.click(screen.getByRole("switch", { name: label }));
      expect(lastSaved().slack.manualWorkflows).toEqual(expected);
    });

    it("keeps the rest of the Slack settings when a workflow changes", async () => {
      renderPage();
      await userEvent.click(screen.getByRole("switch", { name: "Taking a break" }));
      expect(lastSaved().slack.statuses).toEqual(settings().slack.statuses);
    });
  });

  describe("status timer", () => {
    it("shows the timer switch on by default", () => {
      renderPage();
      expect(screen.getByRole("switch", { name: "Start and stop the timer" })).toBeChecked();
    });

    it("explains in the Finished calls row that matching calls wait as suggestions", () => {
      renderPage();
      expect(screen.getByText("Finished calls")).toBeInTheDocument();
      expect(screen.getByText(/suggestion to approve/)).toBeInTheDocument();
    });

    it("saves the switch off as timetracker.statusTimer and keeps the other timetracker fields", async () => {
      renderPage();
      await userEvent.click(screen.getByRole("switch", { name: "Start and stop the timer" }));
      expect(lastSaved().timetracker).toEqual({ ...settings().timetracker, statusTimer: false });
    });
  });

  describe("Slack channel", () => {
    it("saves the trimmed channel as slack.channel", async () => {
      renderPage();
      await replace(field("Channel"), "  #team-status ");
      await userEvent.keyboard("{Enter}");
      expect(lastSaved().slack).toEqual({ ...settings().slack, channel: "#team-status" });
    });

    it("saves a cleared channel as empty, so nothing is posted", async () => {
      const base = settings();
      renderPage({ slack: { ...base.slack, channel: "#team-status" } });
      expect(field("Channel")).toHaveValue("#team-status");
      await replace(field("Channel"), "");
      await userEvent.tab();
      expect(lastSaved().slack.channel).toBe("");
    });
  });

  describe("Slack status of a workflow", () => {
    it("shows the status as a bar that opens its editor", async () => {
      renderPage();
      const bar = blockOf("Taking a break").getByRole("button", { name: "Edit Slack status" });
      expect(bar).toHaveAttribute("aria-expanded", "false");
      await userEvent.click(bar);
      expect(bar).toHaveAttribute("aria-expanded", "true");
      expect(blockOf("Taking a break").getByRole("textbox", { name: "Status text" })).toHaveValue("AFK");
    });

    it.each(STATUS_BLOCKS)("saves the edited text of %s as slack.statuses.%s only", async (label, key) => {
      renderPage();
      await userEvent.click(blockOf(label).getByRole("button", { name: "Edit Slack status" }));
      await replace(blockOf(label).getByRole("textbox", { name: "Status text" }), "Heads down");
      await userEvent.keyboard("{Enter}");
      const base = settings().slack;
      expect(lastSaved().slack).toEqual({ ...base, statuses: { ...base.statuses, [key]: { ...base.statuses[key], text: "Heads down" } } });
    });

    it("saves a changed presence of the Break status", async () => {
      renderPage();
      await userEvent.click(blockOf("Taking a break").getByRole("button", { name: "Edit Slack status" }));
      await choosePopUp("Presence", "No change", { inside: blockElement("Taking a break") });
      expect(lastSaved().slack.statuses.break.presence).toBe("keep");
    });
  });

  describe("channel messages", () => {
    it("shows the saved message of each status", () => {
      renderPage();
      expect(message("Working and present")).toHaveValue("re");
      expect(message("Taking a break")).toHaveValue("afk");
      expect(message("Done for today")).toHaveValue("off for today :wave:");
    });

    it.each(STATUS_BLOCKS)("saves the edited message of %s as statusMessages.%s on Enter", async (label, key) => {
      renderPage();
      await replace(message(label), "new text");
      await userEvent.keyboard("{Enter}");
      expect(lastSaved().statusMessages).toEqual({ ...settings().statusMessages, [key]: "new text" });
    });

    it("saves an edited message on blur", async () => {
      renderPage();
      await replace(message("Taking a break"), "lunch");
      await userEvent.tab();
      expect(lastSaved().statusMessages.break).toBe("lunch");
    });

    it("saves a cleared message as empty, so nothing is posted", async () => {
      renderPage();
      await replace(message("Working and present"), "");
      await userEvent.tab();
      expect(lastSaved().statusMessages.working).toBe("");
    });

    it("saves nothing while the field is only being typed in", async () => {
      renderPage();
      await replace(message("Working and present"), "half");
      expect(mocked.updateSettings).not.toHaveBeenCalled();
    });

    it("saves the first message of the day as statusMessages.firstWorking", async () => {
      renderPage();
      await replace(field("First of the day"), "good morning");
      await userEvent.keyboard("{Enter}");
      expect(lastSaved().statusMessages).toEqual({ ...settings().statusMessages, firstWorking: "good morning" });
    });

    it("hints the Working message in the first-of-the-day placeholder", () => {
      renderPage();
      expect(field("First of the day")).toHaveAttribute("placeholder", "Same as above: re");
    });
  });

  describe("ask first", () => {
    it("turns the end-of-day check off and says Done for today is set right away", async () => {
      renderPage();
      expect(screen.getByRole("switch", { name: "Ask first" })).toBeChecked();
      await userEvent.click(screen.getByRole("switch", { name: "Ask first" }));
      expect(lastSaved().endOfDay.enabled).toBe(false);
      expect(await screen.findByText("Done for today is set right away.")).toBeInTheDocument();
    });

    it("turns the check back on", async () => {
      renderPage({ endOfDay: { ...settings().endOfDay, enabled: false } });
      expect(screen.getByRole("switch", { name: "Ask first" })).not.toBeChecked();
      await userEvent.click(screen.getByRole("switch", { name: "Ask first" }));
      expect(lastSaved().endOfDay.enabled).toBe(true);
    });
  });

  describe("end-of-day check", () => {
    const withReminder = () => renderPage({ endOfDay: { ...settings().endOfDay, reminder: "Book your hours" } });

    it("shows the saved check", () => {
      withReminder();
      expect(field("Reminder")).toHaveValue("Book your hours");
      expect(field("Question")).toHaveValue("Is today fully tracked?");
      expect(field("Link")).toHaveValue("https://example.com/timesheets");
      expect(field("Message if yes")).toHaveValue("Tracked: Done | _{message}_");
      expect(field("Message if not yet")).toHaveValue("Tracked: Incomplete | _{message}_");
    });

    it.each<[string, keyof EndOfDay]>([
      ["Reminder", "reminder"],
      ["Question", "question"],
      ["Link", "url"],
      ["Message if yes", "done"],
      ["Message if not yet", "incomplete"],
    ])("saves an edited %s", async (label, key) => {
      renderPage();
      await replace(field(label), "changed");
      await userEvent.tab();
      expect(lastSaved().endOfDay).toEqual({ ...settings().endOfDay, [key]: "changed" });
    });

    it.each(["Question", "Message if yes", "Message if not yet"])("saves nothing when the required %s is cleared", async (label) => {
      renderPage();
      await replace(field(label), "");
      await userEvent.tab();
      expect(mocked.updateSettings).not.toHaveBeenCalled();
    });

    it("saves nothing when a required field is only whitespace", async () => {
      renderPage();
      await replace(field("Question"), "   ");
      await userEvent.tab();
      expect(mocked.updateSettings).not.toHaveBeenCalled();
    });

    it.each<[string, keyof EndOfDay]>([
      ["Reminder", "reminder"],
      ["Link", "url"],
    ])("saves a cleared %s as empty", async (label, key) => {
      withReminder();
      await replace(field(label), "");
      await userEvent.tab();
      expect(lastSaved().endOfDay[key]).toBe("");
    });
  });

  describe("daily focus", () => {
    it("shows the saved focus settings", () => {
      renderPage({ focus: { enabled: false, endOfDayTitle: "Wrap-up" } });
      expect(screen.getByRole("switch", { name: "Show the focus list" })).not.toBeChecked();
      expect(field("End-of-day title")).toHaveValue("Wrap-up");
    });

    it("saves the switch as focus.enabled only", async () => {
      renderPage();
      expect(screen.getByRole("switch", { name: "Show the focus list" })).toBeChecked();
      await userEvent.click(screen.getByRole("switch", { name: "Show the focus list" }));
      expect(lastSaved().focus).toEqual({ ...settings().focus, enabled: false });
    });

    it("saves the trimmed end-of-day title", async () => {
      renderPage();
      await replace(field("End-of-day title"), "  Wrap-up ");
      await userEvent.keyboard("{Enter}");
      expect(lastSaved().focus).toEqual({ ...settings().focus, endOfDayTitle: "Wrap-up" });
    });

    it("saves a cleared title as empty, so the reply is just the list", async () => {
      renderPage();
      await replace(field("End-of-day title"), "");
      await userEvent.tab();
      expect(lastSaved().focus.endOfDayTitle).toBe("");
    });
  });

  it("shows no absence or call settings", () => {
    renderPage();
    expect(screen.queryByRole("button", { name: "Add Rule" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Titles" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Watch apps" })).not.toBeInTheDocument();
  });
});
