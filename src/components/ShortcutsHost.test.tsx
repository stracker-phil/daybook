import { installPageKeys } from "@burrow/ui";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../test/apiMock")).createApiMock() }));

import { installCommands } from "../commands";
import { resetStore } from "../state/store";
import { ShortcutsHost } from "./ShortcutsHost";

const OPEN = "{Shift>}?{/Shift}";

describe("ShortcutsHost", () => {
  let removePageKeys: () => void;

  beforeEach(() => {
    vi.clearAllMocks();
    resetStore();
    installCommands("main");
    removePageKeys = installPageKeys();
  });

  afterEach(() => removePageKeys());

  async function openSheet() {
    render(<ShortcutsHost />);
    await userEvent.keyboard(OPEN);
    return screen.findByRole("dialog", { name: "Keyboard shortcuts" });
  }

  const group = (name: string) => within(screen.getByRole("region", { name }));
  const row = (name: string, title: string) => within(group(name).getByText(title).closest("div") as HTMLElement);

  it("renders nothing while closed", () => {
    render(<ShortcutsHost />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens on ? in the Daybook window", async () => {
    expect(await openSheet()).toBeInTheDocument();
  });

  it("heads the Daybook window's keys first and the keys of every window last", async () => {
    await openSheet();
    expect(screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"))).toEqual(["In the Daybook window", "In every window"]);
  });

  it("shows no group for the quick notes editor in the Daybook window", async () => {
    await openSheet();
    expect(screen.queryByRole("region", { name: "In the quick notes editor" })).not.toBeInTheDocument();
  });

  it.each([
    ["In the Daybook window", "Toggle sidebar", "⌃⌘S"],
    ["In the Daybook window", "Toggle inspector", "⌃⌘I"],
    ["In every window", "Larger text", "⌘="],
    ["In every window", "Smaller text", "⌘-"],
  ])("lists %s: %s with %s", async (groupName, title, keys) => {
    await openSheet();
    expect(row(groupName, title).getByLabelText(keys)).toBeInTheDocument();
  });

  it("leaves out a command without a key", async () => {
    await openSheet();
    expect(group("In every window").queryByText("Default text size")).not.toBeInTheDocument();
  });

  it("shows a key the user changed instead of the default", async () => {
    resetStore({ keybindings: { "sidebar.toggle": "Mod+Shift+J" } });
    installCommands("main");
    await openSheet();
    expect(row("In the Daybook window", "Toggle sidebar").getByLabelText("⇧⌘J")).toBeInTheDocument();
  });

  it("closes with the Close button", async () => {
    await openSheet();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes on a second ?", async () => {
    await openSheet();
    await userEvent.keyboard(OPEN);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
