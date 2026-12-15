import { describe, expect, it } from "vitest";
import { settingsShortcut, storedBinding } from "./shortcuts";

describe("storedBinding", () => {
  it.each([
    ["shift+cmd+k", "Mod+Shift+K"],
    ["ctrl+alt+cmd+f", "Mod+Ctrl+Alt+F"],
    ["cmd+,", "Mod+,"],
    ["f5", "F5"],
  ])("writes %s in the stored spelling %s", (shortcut, expected) => {
    expect(storedBinding(shortcut)).toBe(expected);
  });

  it.each([[""], ["cmd"]])("is null for %j, which names no key", (shortcut) => {
    expect(storedBinding(shortcut)).toBeNull();
  });
});

describe("settingsShortcut", () => {
  it.each([
    ["Mod+Shift+K", "shift+cmd+k"],
    ["Mod+Ctrl+Alt+F", "ctrl+alt+cmd+f"],
    ["F5", "f5"],
    ["Mod+,", "cmd+,"],
  ])("writes %s in Settings notation %s", (binding, expected) => {
    expect(settingsShortcut(binding)).toBe(expected);
  });

  it.each([[null], [""]])("is an empty string for %j", (binding) => {
    expect(settingsShortcut(binding)).toBe("");
  });

  it("round-trips with storedBinding", () => {
    expect(settingsShortcut(storedBinding("shift+cmd+k"))).toBe("shift+cmd+k");
  });
});
