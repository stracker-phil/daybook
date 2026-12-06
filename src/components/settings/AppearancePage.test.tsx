import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import type { Settings } from "../../api";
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
    ["Default", "default"],
    ["Light", "light"],
    ["Dark", "dark"],
  ])("previews the %s scheme tile in its own palette", (name, scheme) => {
    render(<AppearancePage s={settings()} set={set} commit={commit} />);
    const button = within(screen.getByRole("group", { name: "Light mode scheme" })).getByRole("button", { name });
    expect(button.firstElementChild).toHaveAttribute("data-scheme", scheme);
  });

  it("saves the dark mode scheme picked", async () => {
    render(<AppearancePage s={settings()} set={set} commit={commit} />);
    await userEvent.click(within(screen.getByRole("group", { name: "Dark mode scheme" })).getByRole("button", { name: "Light" }));
    expect(set).toHaveBeenCalledWith({ darkScheme: "light" });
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
