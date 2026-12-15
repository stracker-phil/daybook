import type { MenuShortcut, PageCommand, ShortcutItem } from "@burrow/ui";
import { acceptsGlobal, registerPageCommands, registerPageScope } from "@burrow/ui";
import { beforeEach, describe, expect, it } from "vitest";
import type { ShortcutOverview } from "../../api";
import { settings } from "../../test/settings";
import { globalAction, globalGroup, holdersIn, menuGroups, windowGroups, withHotkey, withKeybinding } from "./shortcutRows";

const cmd = (id: string, scope: string | undefined, defaultBinding?: string): PageCommand => ({ id, title: `Title of ${id}`, scope, defaultBinding, run: () => {} });

const everywhere = cmd("zoom", undefined, "Mod+1");
const inHub = cmd("sidebar", "hub", "Mod+2");
const inNotes = cmd("present", "quickNotes", "Mod+3");
const unbound = cmd("inspector", "hub");

beforeEach(() => {
  registerPageScope({ id: "hub", label: "In the Daybook window", isActive: () => true });
  registerPageScope({ id: "quickNotes", label: "In the quick notes editor", isActive: () => true });
  registerPageCommands([inNotes, inHub, everywhere, unbound]);
});

const menuKey = (command: string, label: string, key: string | null, menu = "File"): MenuShortcut => ({ menu, label, command, defaultKey: key, key });

const overview = (patch: Partial<ShortcutOverview> = {}): ShortcutOverview => ({
  registered: true,
  global: [
    { action: "journal", command: "journal:open", title: "Open journal", help: "Answer today's journal.", defaultShortcut: "" },
    { action: "search", command: "search:open", title: "Search vault", help: "Find notes.", defaultShortcut: "ctrl+alt+cmd+f" },
  ],
  menu: [],
  ...patch,
});

describe("globalAction", () => {
  it("reads the hotkeys key of a global row", () => {
    expect(globalAction("hotkeys.journal")).toBe("journal");
  });

  it("is null for a command's row", () => {
    expect(globalAction("sidebar.toggle")).toBeNull();
  });
});

describe("globalGroup", () => {
  const hotkeys = { ...settings().hotkeys, journal: "ctrl+alt+cmd+n", search: "" };

  it("lists a row per global shortcut with the stored key and the default as bindings", () => {
    const group = globalGroup(overview(), hotkeys);
    expect(group.title).toBe("In every app");
    expect(group.rows.map((r) => [r.id, r.title, r.description])).toEqual([
      ["hotkeys.journal", "Open journal", "Answer today's journal."],
      ["hotkeys.search", "Search vault", "Find notes."],
    ]);
    expect(group.rows.map((r) => r.binding)).toEqual(["Mod+Ctrl+Alt+N", null]);
    expect(group.rows.map((r) => r.defaultBinding)).toEqual([null, "Mod+Ctrl+Alt+F"]);
  });

  it("takes a recorded chord only when acceptsGlobal does", () => {
    expect(globalGroup(overview(), hotkeys).rows.every((r) => r.accepts === acceptsGlobal)).toBe(true);
  });

  it.each([
    ["a system key", "cmd+space", "Spotlight"],
    ["a standard menu key", "cmd+c", "Copy"],
    ["a standard menu key with a modifier", "shift+cmd+z", "Redo"],
  ])("names the holder of %s (%s) in the row's description", (_kind, shortcut, holder) => {
    const group = globalGroup(overview(), { ...hotkeys, search: shortcut });
    expect(group.rows[1].description).toBe(`Also used by ${holder}.`);
  });

  it("names a menu key a shortcut has, whatever the spelling", () => {
    const group = globalGroup(overview({ menu: [menuKey("palette:open", "Command palette", "Mod+K")] }), { ...hotkeys, search: "cmd+k" });
    expect(group.rows[1].description).toBe("Also used by Command palette.");
  });

  it("does not match an empty shortcut to a menu item without a key", () => {
    const group = globalGroup(overview({ menu: [menuKey("x:open", "Without key", null)] }), hotkeys);
    expect(group.rows[1].description).toBe("Find notes.");
  });

  it.each([
    [true, false],
    [false, true],
  ])("registered %s: the debug note is %s", (registered, noted) => {
    const description = globalGroup(overview({ registered }), hotkeys).description as string;
    expect(description.includes("The debug build registers none")).toBe(noted);
  });
});

describe("menuGroups", () => {
  it("is empty without menu keys", () => {
    expect(menuGroups([])).toEqual([]);
  });

  it("lists every key in one fixed group, with the menu as each row's description", () => {
    const [group, ...rest] = menuGroups([menuKey("palette:open", "Command palette", "Mod+K", "View"), menuKey("window:close", "Close window", "Mod+W")]);
    expect(rest).toEqual([]);
    expect(group.title).toBe("In every Daybook window");
    expect(group.description).toBe("The app menu's keys; they can't be changed.");
    expect(group.rows.map((r) => [r.title, r.description, r.binding, r.fixed])).toEqual([
      ["Command palette", "View", "Mod+K", true],
      ["Close window", "File", "Mod+W", true],
    ]);
  });

  it("gives two keys of one command different row ids", () => {
    const [group] = menuGroups([menuKey("window:close", "Close window", "Mod+Q"), menuKey("window:close", "Close window", "Mod+W")]);
    const ids = group.rows.map((r) => r.id);
    expect(new Set(ids).size).toBe(2);
  });
});

describe("windowGroups", () => {
  it("groups the commands by scope under its label, every window first, then in the order the scopes came", () => {
    const groups = windowGroups([inNotes, inHub, everywhere, unbound], {});
    expect(groups.map((g) => g.title)).toEqual(["In every window", "In the quick notes editor", "In the Daybook window"]);
    expect(groups.map((g) => g.rows.map((r) => r.id))).toEqual([["zoom"], ["present"], ["sidebar", "inspector"]]);
  });

  it("leaves out a scope without commands, and every window when nothing is unscoped", () => {
    expect(windowGroups([inHub], {}).map((g) => g.title)).toEqual(["In the Daybook window"]);
  });

  it("reads the key from the overrides and the default from the command", () => {
    const [row] = windowGroups([inHub], { sidebar: "Mod+9" })[0].rows;
    expect(row.binding).toBe("Mod+9");
    expect(row.defaultBinding).toBe("Mod+2");
  });

  it("shows a removed key as none, and a command without a default as none", () => {
    const rows = windowGroups([inHub, unbound], { sidebar: null })[0].rows;
    expect(rows.map((r) => [r.binding, r.defaultBinding])).toEqual([
      [null, "Mod+2"],
      [null, null],
    ]);
  });
});

describe("holdersIn", () => {
  const rows: ShortcutItem[] = [
    { id: "a", title: "A", binding: "Mod+K", defaultBinding: null },
    { id: "b", title: "B", binding: "Mod+K", defaultBinding: null },
    { id: "c", title: "C", binding: "Mod+J", defaultBinding: null },
    { id: "d", title: "D", binding: null, defaultBinding: null },
  ];

  it("names the other rows with the binding, in any spelling", () => {
    expect(holdersIn(rows, rows[2], "cmd+k")).toEqual([
      { id: "a", title: "A" },
      { id: "b", title: "B" },
    ]);
  });

  it("leaves out the row itself", () => {
    expect(holdersIn(rows, rows[0], "Mod+K")).toEqual([{ id: "b", title: "B" }]);
  });

  it("finds none for a free binding", () => {
    expect(holdersIn(rows, rows[2], "Mod+L")).toEqual([]);
  });
});

describe("withHotkey", () => {
  const hotkeys = { ...settings().hotkeys, journal: "ctrl+alt+cmd+n", search: "ctrl+alt+cmd+f", hub: "" };

  it("sets the action in Settings notation and keeps the others", () => {
    expect(withHotkey(hotkeys, "hub", "Mod+Shift+K", [])).toEqual({ ...hotkeys, hub: "shift+cmd+k" });
  });

  it("clears the action with an empty string for none", () => {
    expect(withHotkey(hotkeys, "search", null, [])).toEqual({ ...hotkeys, search: "" });
  });

  it("clears the global rows it takes the key from and ignores other ids", () => {
    expect(withHotkey(hotkeys, "hub", "Mod+Ctrl+Alt+N", ["hotkeys.journal", "sidebar.toggle"])).toEqual({ ...hotkeys, hub: "ctrl+alt+cmd+n", journal: "" });
  });
});

describe("withKeybinding", () => {
  it("sets the key and keeps the other overrides", () => {
    expect(withKeybinding({ zoom: "Mod+7" }, "sidebar", "Mod+9", [])).toEqual({ zoom: "Mod+7", sidebar: "Mod+9" });
  });

  it("sets null to remove the key", () => {
    expect(withKeybinding({}, "sidebar", null, [])).toEqual({ sidebar: null });
  });

  it("drops the override when the key is the default", () => {
    expect(withKeybinding({ sidebar: "Mod+9", zoom: "Mod+7" }, "sidebar", "Mod+2", [])).toEqual({ zoom: "Mod+7" });
  });

  it("overrides a command without a default when a key is set", () => {
    expect(withKeybinding({}, "inspector", "Mod+5", [])).toEqual({ inspector: "Mod+5" });
  });

  it("leaves the commands it takes the key from without one", () => {
    expect(withKeybinding({}, "sidebar", "Mod+1", ["zoom"])).toEqual({ sidebar: "Mod+1", zoom: null });
  });

  it("drops the override at the default key and still clears the holders", () => {
    expect(withKeybinding({ sidebar: "Mod+9" }, "sidebar", "Mod+2", ["inspector"])).toEqual({ inspector: null });
  });
});
