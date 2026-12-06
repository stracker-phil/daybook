import { registerPageCommands, type PageCommand } from "@burrow/ui";
import { beforeEach, describe, expect, it } from "vitest";
import type { GlobalShortcut } from "../../api";
import { settings } from "../../test/settings";
import { assigned, globalKeyChange, reassigned, windowKeyChange, windowShortcut, windowShortcutGroups } from "./shortcutRows";

const cmd = (id: string, scope: string | undefined, defaultBinding?: string): PageCommand => ({ id, title: `Title of ${id}`, scope, defaultBinding, run: () => {} });

const everywhere = cmd("zoom", undefined, "Mod+1");
const inHub = cmd("sidebar", "hub", "Mod+2");
const inNotes = cmd("present", "quickNotes", "Mod+3");
const unbound = cmd("inspector", "hub");

beforeEach(() => {
  registerPageCommands([inNotes, inHub, everywhere, unbound]);
});

describe("windowShortcut", () => {
  it("writes the default key in the stored spelling", () => {
    const loose = cmd("loose", "hub", "shift+mod+k");
    registerPageCommands([loose]);
    expect(windowShortcut(loose, {})).toMatchObject({ key: "Mod+Shift+K", defaultKey: "Mod+Shift+K", overridden: false });
  });

  it("is not overridden at the default key", () => {
    expect(windowShortcut(inHub, {})).toMatchObject({ key: "Mod+2", defaultKey: "Mod+2", overridden: false });
  });

  it("is overridden with another key", () => {
    expect(windowShortcut(inHub, { sidebar: "Mod+9" })).toMatchObject({ key: "Mod+9", defaultKey: "Mod+2", overridden: true });
  });

  it("is overridden when the default key is removed", () => {
    expect(windowShortcut(inHub, { sidebar: null })).toMatchObject({ key: null, overridden: true });
  });

  it("is not overridden when a command without a default has no key", () => {
    expect(windowShortcut(unbound, {})).toMatchObject({ key: null, defaultKey: null, overridden: false });
  });
});

describe("windowShortcutGroups", () => {
  it("groups the commands by scope under its label, the widest scope first", () => {
    const groups = windowShortcutGroups([inNotes, inHub, everywhere, unbound], {});
    expect(groups.map((g) => g.title)).toEqual(["In every window", "In the quick notes editor", "In the Daybook window"]);
    expect(groups.map((g) => g.rows.map((r) => r.command.id))).toEqual([["zoom"], ["present"], ["sidebar", "inspector"]]);
  });

  it("leaves out a scope without commands", () => {
    expect(windowShortcutGroups([inHub], {}).map((g) => g.title)).toEqual(["In the Daybook window"]);
  });
});

describe("windowKeyChange", () => {
  it("assigns a free key without asking", () => {
    expect(windowKeyChange(windowShortcut(inHub, {}), "Mod+9", {})).toEqual({ next: { sidebar: "Mod+9" } });
  });

  it("does nothing for the key it already has", () => {
    expect(windowKeyChange(windowShortcut(inHub, {}), "Mod+2", {})).toBeNull();
    expect(windowKeyChange(windowShortcut(unbound, {}), null, {})).toBeNull();
  });

  it("removes the key without a holder", () => {
    expect(windowKeyChange(windowShortcut(inHub, {}), null, {})).toEqual({ next: { sidebar: null } });
  });

  it("drops the override when the default key comes back", () => {
    const overrides = { sidebar: "Mod+9", zoom: "Mod+7" };
    expect(windowKeyChange(windowShortcut(inHub, overrides), "Mod+2", overrides)).toEqual({ next: { zoom: "Mod+7" } });
  });

  it.each([
    ["wider", inHub, "Mod+1", "zoom", "Title of zoom"],
    ["narrower", everywhere, "Mod+2", "sidebar", "Title of sidebar"],
    ["the same", unbound, "Mod+2", "sidebar", "Title of sidebar"],
  ])("names the holder in a %s scope and clears its key", (_scope, command, key, holderId, holderTitle) => {
    expect(windowKeyChange(windowShortcut(command, {}), key, {})).toEqual({
      next: { [command.id]: key, [holderId]: null },
      holder: holderTitle,
    });
  });

  it("does not ask for a key a sibling scope has, which is never active together", () => {
    expect(windowKeyChange(windowShortcut(inNotes, {}), "Mod+2", {})).toEqual({ next: { present: "Mod+2" } });
  });

  it("follows the overrides: a moved key is free and the new one is held", () => {
    const overrides = { zoom: "Mod+7" };
    expect(windowKeyChange(windowShortcut(inHub, overrides), "Mod+1", overrides)?.holder).toBeUndefined();
    expect(windowKeyChange(windowShortcut(inHub, overrides), "Mod+7", overrides)?.holder).toBe("Title of zoom");
  });

  it("does not ask for a key whose holder had it removed", () => {
    const overrides = { zoom: null };
    expect(windowKeyChange(windowShortcut(inHub, overrides), "Mod+1", overrides)?.holder).toBeUndefined();
  });
});

describe("globalKeyChange", () => {
  const global: GlobalShortcut[] = [
    { action: "journal", command: "journal:open", title: "Open journal", help: "", defaultShortcut: "" },
    { action: "search", command: "search:open", title: "Search vault", help: "", defaultShortcut: "ctrl+alt+cmd+f" },
  ];
  const hotkeys = { ...settings().hotkeys, journal: "ctrl+alt+cmd+n", search: "ctrl+alt+cmd+f" };

  it("assigns a free shortcut and keeps the others", () => {
    expect(globalKeyChange("journal", "ctrl+alt+cmd+j", global, hotkeys)).toEqual({ next: { ...hotkeys, journal: "ctrl+alt+cmd+j" } });
  });

  it("does nothing for the shortcut it already has", () => {
    expect(globalKeyChange("journal", "ctrl+alt+cmd+n", global, hotkeys)).toBeNull();
  });

  it("removes a shortcut with an empty string, without asking", () => {
    expect(globalKeyChange("journal", "", global, hotkeys)).toEqual({ next: { ...hotkeys, journal: "" } });
  });

  it("names the other action holding the shortcut and clears it", () => {
    expect(globalKeyChange("search", "ctrl+alt+cmd+n", global, hotkeys)).toEqual({
      next: { ...hotkeys, search: "ctrl+alt+cmd+n", journal: "" },
      holder: "Open journal",
    });
  });
});

describe("assigned", () => {
  it("sets the key and keeps the other overrides", () => {
    expect(assigned({ zoom: "Mod+7" }, windowShortcut(inHub, {}), "Mod+9")).toEqual({ zoom: "Mod+7", sidebar: "Mod+9" });
  });

  it("sets null to remove the key", () => {
    expect(assigned({}, windowShortcut(inHub, {}), null)).toEqual({ sidebar: null });
  });

  it("removes the override when the key is the default", () => {
    const row = windowShortcut(inHub, { sidebar: "Mod+9" });
    expect(assigned({ sidebar: "Mod+9", zoom: "Mod+7" }, row, "Mod+2")).toEqual({ zoom: "Mod+7" });
  });

  it("overrides a command without a default when its key is removed or set", () => {
    expect(assigned({}, windowShortcut(unbound, {}), "Mod+5")).toEqual({ inspector: "Mod+5" });
  });
});

describe("reassigned", () => {
  it("sets the key and leaves the holder without one", () => {
    expect(reassigned({}, windowShortcut(inHub, {}), "Mod+1", everywhere)).toEqual({ sidebar: "Mod+1", zoom: null });
  });

  it("drops the override when the key is the default, and still clears the holder", () => {
    const row = windowShortcut(inHub, { sidebar: "Mod+9" });
    expect(reassigned({ sidebar: "Mod+9" }, row, "Mod+2", unbound)).toEqual({ inspector: null });
  });
});
