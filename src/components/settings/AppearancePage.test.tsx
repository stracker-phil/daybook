import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { ACCENTS, type Settings } from "../../api";
import { choose } from "../../test/popUp";
import { settings } from "../../test/settings";
import { AppearancePage } from "./AppearancePage";

const set = vi.fn<(patch: Partial<Settings>) => void>();
const commit = vi.fn(async () => null);

describe("AppearancePage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the Look, Text and Day timeline groups and no rail settings", () => {
    render(<AppearancePage s={settings()} set={set} commit={commit} />);
    for (const title of ["Look", "Text", "Day timeline"]) {
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    }
    expect(screen.queryByRole("heading", { name: "Showing the Rail" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Captions" })).not.toBeInTheDocument();
  });

  it.each([
    ["Light mode scheme", "Default", { lightScheme: "default", darkScheme: "dark" }],
    ["Dark mode scheme", "Dark", { lightScheme: "default", darkScheme: "dark" }],
    ["Light mode scheme", "Light", { lightScheme: "light", darkScheme: "dark" }],
  ] as const)("checks only the stored scheme in the %s picker (%s)", (group, checked, patch) => {
    render(<AppearancePage s={settings(patch)} set={set} commit={commit} />);
    const radios = within(screen.getByRole("radiogroup", { name: group })).getAllByRole("radio");
    expect(radios.map((radio) => radio.textContent)).toEqual(["Default", "Light", "Dark"]);
    expect(radios.filter((radio) => radio.getAttribute("aria-checked") === "true").map((radio) => radio.textContent)).toEqual([checked]);
  });

  it("saves the light mode scheme picked", async () => {
    render(<AppearancePage s={settings()} set={set} commit={commit} />);
    await userEvent.click(within(screen.getByRole("radiogroup", { name: "Light mode scheme" })).getByRole("radio", { name: "Dark" }));
    expect(set).toHaveBeenCalledWith({ lightScheme: "dark" });
  });

  it("saves the dark mode scheme picked", async () => {
    render(<AppearancePage s={settings()} set={set} commit={commit} />);
    await userEvent.click(within(screen.getByRole("radiogroup", { name: "Dark mode scheme" })).getByRole("radio", { name: "Light" }));
    expect(set).toHaveBeenCalledWith({ darkScheme: "light" });
  });

  describe("accent", () => {
    const swatches = () => within(screen.getByRole("radiogroup", { name: "Accent" })).getAllByRole("radio");

    it("offers System first, then one swatch per accent hue", () => {
      render(<AppearancePage s={settings()} set={set} commit={commit} />);
      expect(swatches().map((swatch) => swatch.getAttribute("aria-label"))).toEqual(["System", ...ACCENTS.map((hue) => hue[0].toUpperCase() + hue.slice(1))]);
    });

    it("checks the stored hue", () => {
      render(<AppearancePage s={settings({ accent: "teal" })} set={set} commit={commit} />);
      expect(swatches().filter((swatch) => swatch.getAttribute("aria-checked") === "true").map((swatch) => swatch.getAttribute("aria-label"))).toEqual(["Teal"]);
    });

    it("checks System while the accent follows macOS", () => {
      render(<AppearancePage s={settings({ accent: "system" })} set={set} commit={commit} />);
      expect(screen.getByRole("radio", { name: "System" })).toHaveAttribute("aria-checked", "true");
    });

    it("saves the hue picked", async () => {
      render(<AppearancePage s={settings()} set={set} commit={commit} />);
      await userEvent.click(screen.getByRole("radio", { name: "Blue" }));
      expect(set).toHaveBeenCalledWith({ accent: "blue" });
    });

    it("saves system when System is picked", async () => {
      render(<AppearancePage s={settings()} set={set} commit={commit} />);
      await userEvent.click(screen.getByRole("radio", { name: "System" }));
      expect(set).toHaveBeenCalledWith({ accent: "system" });
    });
  });

  describe("text size", () => {
    const sizes = () => within(screen.getByRole("group", { name: "Text size" }));

    it("presses only the stored size", () => {
      render(<AppearancePage s={settings({ textSize: "large" })} set={set} commit={commit} />);
      expect(sizes().getByRole("button", { name: "Large" })).toHaveAttribute("aria-pressed", "true");
      expect(sizes().getByRole("button", { name: "Medium" })).toHaveAttribute("aria-pressed", "false");
      expect(sizes().getByRole("button", { name: "Small" })).toHaveAttribute("aria-pressed", "false");
    });

    it.each([
      ["Small", "small"],
      ["Large", "large"],
    ])("saves the size picked (%s)", async (name, textSize) => {
      render(<AppearancePage s={settings()} set={set} commit={commit} />);
      await userEvent.click(sizes().getByRole("button", { name }));
      expect(set).toHaveBeenCalledWith({ textSize });
    });
  });

  it.each([
    ["Starts at", 9, { firstHour: 9, lastHour: 24 }],
    ["Ends at", 18, { firstHour: 0, lastHour: 18 }],
  ])("saves the hour picked in %s as a number", async (name, hour, timeline) => {
    render(<AppearancePage s={settings()} set={set} commit={commit} />);
    await choose(name, new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(2000, 0, 1, hour)));
    expect(set).toHaveBeenCalledWith({ timeline });
  });
});
