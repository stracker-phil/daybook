import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, type Settings } from "../../api";
import { resetStore } from "../../state/store";
import { settings } from "../../test/settings";
import { SettingsWindow } from "./SettingsWindow";

const mocked = vi.mocked(api, true);

function renderPage(patch: Partial<Settings> = {}) {
  resetStore({ settings: settings(patch) });
  window.history.pushState({}, "", "/?page=absences");
  render(<SettingsWindow />);
}

const lastSaved = () => mocked.updateSettings.mock.lastCall![0] as Pick<Settings, "statusRules">;
const field = (name: string) => screen.getByRole("textbox", { name });
const rules = () => settings().statusRules;
const rule = (hours: number) => within(screen.getByRole("switch", { name: `Absence within ${hours} hours` }).closest(".lead-block") as HTMLElement);

async function replace(input: HTMLElement, text: string) {
  await userEvent.clear(input);
  if (text) await userEvent.type(input, text);
}

describe("AbsencesPage", () => {
  beforeEach(() => vi.clearAllMocks());

  describe("before an absence", () => {
    it("shows one switch per rule named by its hours, with the hours inline", () => {
      renderPage();
      expect(screen.getByRole("heading", { name: "Before an absence" })).toBeInTheDocument();
      expect(screen.getByRole("switch", { name: "Absence within 8 hours" })).toBeChecked();
      expect(rule(8).getByRole("spinbutton", { name: "Hours before" })).toHaveValue(8);
      expect(rule(168).getByRole("spinbutton", { name: "Hours before" })).toHaveValue(168);
    });

    it("saves a rule switched off", async () => {
      renderPage();
      await userEvent.click(screen.getByRole("switch", { name: "Absence within 168 hours" }));
      expect(lastSaved().statusRules.rules).toEqual([rules().rules[0], { ...rules().rules[1], enabled: false }]);
    });

    it("saves the hours of a rule", async () => {
      renderPage();
      await replace(rule(8).getByRole("spinbutton", { name: "Hours before" }), "12");
      await userEvent.keyboard("{Enter}");
      expect(lastSaved().statusRules.rules).toEqual([{ ...rules().rules[0], hours: 12 }, rules().rules[1]]);
    });

    it.each(["0", "1441"])("shows the range message instead of snapping back for %s hours", async (text) => {
      renderPage();
      const hours = rule(8).getByRole("spinbutton", { name: "Hours before" });
      await replace(hours, text);
      await userEvent.keyboard("{Enter}");
      expect(await rule(8).findByRole("alert")).toHaveTextContent("Enter a whole number from 1 to 1440.");
      expect(hours).toHaveValue(Number(text));
      expect(mocked.updateSettings).not.toHaveBeenCalled();
    });

    it("saves the Slack status of a rule", async () => {
      renderPage();
      await userEvent.click(rule(8).getByRole("button", { name: "Edit Slack status" }));
      await replace(rule(8).getByRole("textbox", { name: "Status text" }), "Out soon");
      await userEvent.keyboard("{Enter}");
      expect(lastSaved().statusRules.rules).toEqual([{ ...rules().rules[0], slack: { ...rules().rules[0].slack, text: "Out soon" } }, rules().rules[1]]);
    });

    it("removes only the rule whose Remove Rule is clicked", async () => {
      renderPage();
      await userEvent.click(rule(8).getByRole("button", { name: "Remove Rule" }));
      expect(lastSaved().statusRules.rules).toEqual([rules().rules[1]]);
    });

    it("keeps a refused draft with its own rule when the rule above is removed", async () => {
      renderPage();
      await replace(rule(168).getByRole("spinbutton", { name: "Hours before" }), "0");
      await userEvent.click(rule(8).getByRole("button", { name: "Remove Rule" }));
      await waitFor(() => expect(screen.queryByRole("switch", { name: "Absence within 8 hours" })).not.toBeInTheDocument());
      expect(rule(168).getByRole("spinbutton", { name: "Hours before" })).toHaveValue(0);
      expect(rule(168).getByRole("alert")).toHaveTextContent("Enter a whole number from 1 to 1440.");
    });

    it("appends a 24 hour rule with a default status from Add Rule", async () => {
      renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Add Rule" }));
      expect(lastSaved().statusRules.rules).toEqual([
        ...rules().rules,
        { hours: 24, enabled: true, slack: { keepStatus: false, emoji: ":information_source:", text: "Away {when}", presence: "keep" } },
      ]);
    });
  });

  describe("what counts as an absence", () => {
    it("shows the saved absence settings under its heading", () => {
      renderPage();
      expect(screen.getByRole("heading", { name: "What counts as an absence" })).toBeInTheDocument();
      expect(field("Titles")).toHaveValue("Out of office");
      expect(screen.getByRole("spinbutton", { name: "Busy blocks from" })).toHaveValue(8);
      expect(field("Time zone label")).toHaveValue("");
    });

    it("saves the comma list of absence titles", async () => {
      renderPage();
      await replace(field("Titles"), "Out of office, Vacation ,, Sick");
      await userEvent.keyboard("{Enter}");
      expect(lastSaved().statusRules).toEqual({ ...rules(), absenceTitles: ["Out of office", "Vacation", "Sick"] });
    });

    it("saves the minimum busy hours", async () => {
      renderPage();
      await replace(screen.getByRole("spinbutton", { name: "Busy blocks from" }), "6");
      await userEvent.keyboard("{Enter}");
      expect(lastSaved().statusRules.minBusyHours).toBe(6);
    });

    it("saves the trimmed time zone label", async () => {
      renderPage();
      await replace(field("Time zone label"), "  CEST ");
      await userEvent.keyboard("{Enter}");
      expect(lastSaved().statusRules.tzLabel).toBe("CEST");
    });
  });
});
