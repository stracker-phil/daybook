import { bindingOf, chordLabel } from "@burrow/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../test/apiMock")).createApiMock() }));

import { resetStore, useStore } from "../state/store";
import { installCommands } from "./index";

describe("Daybook's keys in Burrow's registry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetStore();
  });

  it.each([
    ["sidebar.toggle", "Mod+Ctrl+S", "⌃⌘S"],
    ["inspector.toggle", "Mod+Ctrl+I", "⌃⌘I"],
    ["zoom.in", "Mod+=", "⌘="],
    ["zoom.out", "Mod+-", "⌘-"],
  ])("gives %s its default key %s, written %s", (id, binding, label) => {
    installCommands("main");
    expect(bindingOf(id)).toBe(binding);
    expect(chordLabel(bindingOf(id))).toBe(label);
  });

  it("gives zoom.reset no key, since ⌘0 belongs to the native menu", () => {
    installCommands("main");
    expect(bindingOf("zoom.reset")).toBeNull();
  });

  it("applies the user's override over the default", () => {
    useStore.getState().applyKeybindings({ "sidebar.toggle": "Mod+Shift+J" });
    installCommands("main");
    expect(bindingOf("sidebar.toggle")).toBe("Mod+Shift+J");
    expect(chordLabel(bindingOf("sidebar.toggle"))).toBe("⇧⌘J");
  });

  it("leaves a command without a key when its override is null", () => {
    useStore.getState().applyKeybindings({ "sidebar.toggle": null });
    installCommands("main");
    expect(bindingOf("sidebar.toggle")).toBeNull();
  });

  it("keeps the other defaults when one key is overridden", () => {
    useStore.getState().applyKeybindings({ "sidebar.toggle": "Mod+Shift+J" });
    installCommands("main");
    expect(bindingOf("inspector.toggle")).toBe("Mod+Ctrl+I");
  });
});
