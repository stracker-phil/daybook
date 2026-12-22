import { shownToasts } from "@burrow/ui";
import { choosePopUp, popUpButton, popUpOptions, popUpValue, withMenus } from "@burrow/ui/testing";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, type Rail, type Settings } from "../../api";
import { resetStore } from "../../state/store";
import { settings } from "../../test/settings";
import { RailPage } from "./RailPage";

const mocked = vi.mocked(api, true);
const save = vi.fn<(patch: Partial<Settings>) => void>();

function Harness({ initial }: { initial: Settings }) {
  const [s, setS] = useState(initial);
  return (
    <RailPage
      s={s}
      set={(patch) => {
        save(patch);
        setS((current) => ({ ...current, ...patch }));
      }}
      commit={async () => null}
    />
  );
}

function renderGroups(patch: Partial<Rail> = {}) {
  const base = settings();
  const initial = settings({ rail: { ...base.rail, ...patch } });
  render(withMenus(<Harness initial={initial} />));
  return initial.rail;
}

const savedRail = () => save.mock.lastCall![0].rail!;
const group = (name: string) => within(screen.getByRole("radiogroup", { name }));

describe("RailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetStore({ settings: settings() });
  });

  it("renders the Showing the Rail, Look and Tooltips groups after the untitled first group", () => {
    renderGroups();
    for (const title of ["Showing the Rail", "Look", "Tooltips"]) {
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    }
    expect(screen.queryByRole("heading", { name: "Rail" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show or Hide the Rail" })).toBeInTheDocument();
  });

  it("points the call-detection hint at Calls → Call detection", () => {
    renderGroups();
    expect(screen.getByText(/\(Calls → Call detection\)/)).toBeInTheDocument();
  });

  describe("saving", () => {
    it.each([
      ["Show at the screen edge", { enabled: false }],
      ["Keep it visible during meetings", { showDuringMeetings: false }],
      ["Captions", { captions: true }],
      ["Fade when idle", { fadeWhenIdle: true }],
      ["Show choices in tooltips", { hoverMenus: false }],
    ] as [string, Partial<Rail>][])("saves the rail with %s toggled", async (label, patch) => {
      const rail = renderGroups({ captions: false });
      await userEvent.click(screen.getByRole("switch", { name: label }));
      expect(savedRail()).toEqual({ ...rail, ...patch });
    });

    it.each([
      ["Edges", "Both", { edges: "both" }],
      ["Trigger along", "Beside the rail", { triggerSpan: "rail" }],
      ["Edge during a call", "Left", { callEdge: "left" }],
      ["Position during a call", "Bottom", { callPosition: "bottom" }],
      ["Appearance", "Dark", { theme: "dark" }],
      ["Shape", "Floating icons", { shape: "floating" }],
      ["Size", "Large", { size: "large" }],
      ["Hover highlight", "Gray", { highlight: "gray" }],
      ["Position", "Top", { position: "top" }],
    ] as [string, string, Partial<Rail>][])("saves the rail when %s is set to %s", async (label, button, patch) => {
      const rail = renderGroups();
      await userEvent.click(group(label).getByRole("radio", { name: button }));
      expect(savedRail()).toEqual({ ...rail, ...patch });
    });

    it.each([
      ["Trigger zone", "Wide (12 pt)", { triggerWidth: 12 }],
      ["Show after", "0.7 s", { showDelay: 700 }],
      ["Hide after", "3 s", { hideDelay: 3000 }],
      ["First tooltip after", "Long", { tooltipDelay: 600 }],
    ] as [string, string, Partial<Rail>][])("saves %s as a number when %s is picked", async (label, option, patch) => {
      const rail = renderGroups();
      await choosePopUp(label, option);
      expect(savedRail()).toEqual({ ...rail, ...patch });
    });

    it("keeps a preset pop-up in a disabled row disabled and saves nothing when it is clicked", async () => {
      renderGroups({ enabled: false });
      await userEvent.click(popUpButton("Show after"));
      expect(popUpButton("Show after")).toBeDisabled();
      expect(screen.queryByRole("menuitemradio")).not.toBeInTheDocument();
      expect(save).not.toHaveBeenCalled();
    });

    it("checks the saved value in a segmented control", () => {
      renderGroups({ shape: "docked" });
      expect(group("Shape").getByRole("radio", { name: "Docked" })).toBeChecked();
      expect(group("Shape").getByRole("radio", { name: "Pill" })).not.toBeChecked();
    });
  });

  describe("values outside the presets", () => {
    it.each([
      ["Trigger zone", { triggerWidth: 3 }, "3 pt"],
      ["Show after", { showDelay: 250 }, "250 ms"],
      ["Hide after", { hideDelay: 1000 }, "1000 ms"],
      ["First tooltip after", { tooltipDelay: 450 }, "450 ms"],
    ] as [string, Partial<Rail>, string][])("shows the %s value as its own selected option", async (label, patch, text) => {
      renderGroups(patch);
      expect(await popUpOptions(label)).toContain(text);
      expect(popUpValue(label)).toBe(text);
    });

    it("lists no extra option for a value that is a preset", async () => {
      renderGroups({ triggerWidth: 6 });
      expect(await popUpOptions("Trigger zone")).toEqual(["Very edge (1 pt)", "Narrow (2 pt)", "Medium (6 pt)", "Wide (12 pt)", "Extra wide (24 pt)"]);
    });
  });

  describe("controls that depend on others", () => {
    it("enables the edge triggers while Show at the screen edge is on", () => {
      renderGroups();
      expect(popUpButton("Trigger zone")).toBeEnabled();
      expect(popUpButton("Show after")).toBeEnabled();
      for (const button of group("Trigger along").getAllByRole("radio")) expect(button).toBeEnabled();
    });

    it("disables Trigger zone, Show after and Trigger along while Show at the screen edge is off", async () => {
      renderGroups();
      await userEvent.click(screen.getByRole("switch", { name: "Show at the screen edge" }));
      expect(popUpButton("Trigger zone")).toBeDisabled();
      expect(popUpButton("Show after")).toBeDisabled();
      for (const button of group("Trigger along").getAllByRole("radio")) expect(button).toBeDisabled();
    });

    it("keeps Hide after and the tooltip delay enabled while Show at the screen edge is off", () => {
      renderGroups({ enabled: false });
      expect(popUpButton("Hide after")).toBeEnabled();
      expect(popUpButton("First tooltip after")).toBeEnabled();
    });

    it("disables Trigger along when Position is At the pointer, and enables it again for another position", async () => {
      renderGroups();
      await userEvent.click(group("Position").getByRole("radio", { name: "At the pointer" }));
      for (const button of group("Trigger along").getAllByRole("radio")) expect(button).toBeDisabled();
      await userEvent.click(group("Position").getByRole("radio", { name: "Top" }));
      for (const button of group("Trigger along").getAllByRole("radio")) expect(button).toBeEnabled();
    });

    it("disables the call edge and position when Keep it visible during meetings is off", async () => {
      renderGroups();
      for (const name of ["Edge during a call", "Position during a call"]) {
        for (const button of group(name).getAllByRole("radio")) expect(button).toBeEnabled();
      }
      await userEvent.click(screen.getByRole("switch", { name: "Keep it visible during meetings" }));
      for (const name of ["Edge during a call", "Position during a call"]) {
        for (const button of group(name).getAllByRole("radio")) expect(button).toBeDisabled();
      }
    });
  });

  describe("Show or Hide the Rail", () => {
    it("runs the rail toggle command", async () => {
      renderGroups();
      await userEvent.click(screen.getByRole("button", { name: "Show or Hide the Rail" }));
      expect(mocked.runCommand).toHaveBeenCalledWith("rail:toggle");
    });

    it("shows an error toast when the command fails", async () => {
      mocked.runCommand.mockRejectedValue({ kind: "io", message: "No screen", code: null });
      renderGroups();
      await userEvent.click(screen.getByRole("button", { name: "Show or Hide the Rail" }));
      await vi.waitFor(() => expect(shownToasts()[0]?.message).toContain("Couldn't show the rail: No screen"));
    });
  });
});
