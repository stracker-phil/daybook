import type { Chord } from "@burrow/ui";
import { describe, expect, it } from "vitest";
import { acceptsGlobal, findShortcutConflict, settingsShortcut, storedBinding } from "./shortcuts";

const chord = (key: string, modifiers: Partial<Omit<Chord, "key">> = {}): Chord => ({ mod: false, ctrl: false, alt: false, shift: false, key, ...modifiers });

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

describe("acceptsGlobal", () => {
  it.each([
    ["a letter with ⌘", chord("K", { mod: true })],
    ["a digit with ⌃", chord("5", { ctrl: true })],
    ["punctuation with ⌥", chord(",", { alt: true })],
    ["a named key with ⌘", chord("Space", { mod: true })],
    ["a function key alone", chord("F5")],
    ["a function key with ⇧", chord("F12", { shift: true })],
  ])("takes %s", (_name, pressed) => {
    expect(acceptsGlobal(pressed)).toBe(true);
  });

  it.each([
    ["a plain letter", chord("K")],
    ["a letter with ⇧ only", chord("K", { shift: true })],
    ["a plain named key", chord("Space")],
    ["a key it does not know", chord("Escape", { mod: true })],
  ])("turns down %s", (_name, pressed) => {
    expect(acceptsGlobal(pressed)).toBe(false);
  });
});

describe("findShortcutConflict", () => {
  const taken = [{ shortcut: "CMD+Shift+K", label: "Search" }];

  it.each([["shift+cmd+k"], ["Mod+Shift+K"], ["CMD+SHIFT+K"]])("finds a shortcut taken by another action, written as %s", (spelling) => {
    expect(findShortcutConflict(spelling, taken)?.label).toBe("Search");
  });

  it("finds a stored-form entry from a Settings-notation shortcut", () => {
    expect(findShortcutConflict("shift+cmd+k", [{ shortcut: "Mod+Shift+K", label: "Palette" }])?.label).toBe("Palette");
  });

  it("finds nothing for a different shortcut", () => {
    expect(findShortcutConflict("cmd+k", taken)).toBeUndefined();
  });

  it.each([[undefined], [null], [""]])("finds nothing for %j", (shortcut) => {
    expect(findShortcutConflict(shortcut, taken)).toBeUndefined();
  });

  it("does not match entries without a shortcut to an empty one", () => {
    expect(findShortcutConflict("", [{ shortcut: "", label: "Unbound" }])).toBeUndefined();
  });
});
