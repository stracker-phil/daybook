import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLook } from "@burrow/ui";
import { applyEntryLook, applySettingsLook, lookOf, schemesOf } from "./theme";
import { settings } from "../test/settings";

const root = document.documentElement;
const originalMatchMedia = window.matchMedia;

function installMatchMedia(dark: boolean) {
  const listeners = new Set<() => void>();
  const media = {
    matches: dark,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  };
  window.matchMedia = vi.fn(() => media) as unknown as typeof window.matchMedia;
  return {
    switchTo(nowDark: boolean) {
      media.matches = nowDark;
      listeners.forEach((listener) => listener());
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  delete root.dataset.scheme;
  delete root.dataset.accent;
  root.style.removeProperty("--ui-font-size");
  root.style.removeProperty("--data-font-size");
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

const split = settings({ lightScheme: "default", darkScheme: "light", accent: "teal" });

describe("schemesOf", () => {
  it("pairs the light and dark mode schemes of the settings", () => {
    expect(schemesOf({ lightScheme: "light", darkScheme: "default" })).toEqual({ light: "light", dark: "default" });
  });
});

describe("applySettingsLook", () => {
  it("sets the light mode scheme while macOS is light", () => {
    installMatchMedia(false);
    applySettingsLook(split);
    expect(root.dataset.scheme).toBe("default");
  });

  it("sets the dark mode scheme while macOS is dark", () => {
    installMatchMedia(true);
    applySettingsLook(split);
    expect(root.dataset.scheme).toBe("light");
  });

  it("sets the accent", () => {
    installMatchMedia(false);
    applySettingsLook(settings({ accent: "teal" }));
    expect(root.dataset.accent).toBe("teal");
  });

  it.each([
    ["small", "12px", "11px"],
    ["medium", "13px", "12px"],
    ["large", "15px", "14px"],
  ] as const)("sets the %s text size as %s for the interface and %s for data", (textSize, ui, data) => {
    installMatchMedia(false);
    applySettingsLook(settings({ textSize }));
    expect(root.style.getPropertyValue("--ui-font-size")).toBe(ui);
    expect(root.style.getPropertyValue("--data-font-size")).toBe(data);
  });

  it("falls back to the medium text size for an unknown one", () => {
    installMatchMedia(false);
    applySettingsLook(settings({ textSize: "huge" as never }));
    expect(root.style.getPropertyValue("--ui-font-size")).toBe("13px");
    expect(root.style.getPropertyValue("--data-font-size")).toBe("12px");
  });
});

describe("useLook with lookOf(settings)", () => {
  it("sets the light mode scheme and the accent while macOS is light", () => {
    installMatchMedia(false);
    renderHook(() => useLook(lookOf(split)));
    expect(root.dataset.scheme).toBe("default");
    expect(root.dataset.accent).toBe("teal");
  });

  it("sets the dark mode scheme while macOS is dark", () => {
    installMatchMedia(true);
    renderHook(() => useLook(lookOf(split)));
    expect(root.dataset.scheme).toBe("light");
  });

  it("follows a macOS change between light and dark", () => {
    const system = installMatchMedia(false);
    renderHook(() => useLook(lookOf(split)));
    act(() => system.switchTo(true));
    expect(root.dataset.scheme).toBe("light");
    act(() => system.switchTo(false));
    expect(root.dataset.scheme).toBe("default");
  });

  it("applies a changed scheme setting", () => {
    installMatchMedia(false);
    const { rerender } = renderHook(({ s }) => useLook(lookOf(s)), { initialProps: { s: split } });
    rerender({ s: settings({ lightScheme: "dark", accent: "red" }) });
    expect(root.dataset.scheme).toBe("dark");
    expect(root.dataset.accent).toBe("red");
  });

  it.each([
    ["small", "12px", "11px"],
    ["large", "15px", "14px"],
  ] as const)("sets the %s text size as %s for the interface and %s for data", (textSize, ui, data) => {
    installMatchMedia(false);
    renderHook(() => useLook(lookOf(settings({ textSize }))));
    expect(root.style.getPropertyValue("--ui-font-size")).toBe(ui);
    expect(root.style.getPropertyValue("--data-font-size")).toBe(data);
  });

  it("falls back to the medium text size for an unknown one", () => {
    installMatchMedia(false);
    renderHook(() => useLook(lookOf(settings({ textSize: "huge" as never }))));
    expect(root.style.getPropertyValue("--ui-font-size")).toBe("13px");
  });

  it("uses the default scheme in light mode and the system accent until settings load", () => {
    installMatchMedia(false);
    renderHook(() => useLook(lookOf(null)));
    expect(root.dataset.scheme).toBe("default");
    expect(root.dataset.accent).toBe("system");
  });

  it("uses the dark scheme in dark mode until settings load", () => {
    installMatchMedia(true);
    renderHook(() => useLook(lookOf(null)));
    expect(root.dataset.scheme).toBe("dark");
    expect(root.dataset.accent).toBe("system");
  });

  it("keeps the look a loaded window remembered while settings load", () => {
    installMatchMedia(false);
    const loaded = renderHook(() => useLook(lookOf(split)));
    loaded.unmount();
    delete root.dataset.scheme;
    delete root.dataset.accent;
    renderHook(() => useLook(lookOf(null)));
    expect(root.dataset.scheme).toBe("default");
    expect(root.dataset.accent).toBe("teal");
  });

  it("keeps a remembered dark scheme in light mode instead of the default", () => {
    installMatchMedia(false);
    renderHook(() => useLook(lookOf(settings({ lightScheme: "dark", accent: "red" }))));
    delete root.dataset.scheme;
    renderHook(() => useLook(lookOf(null)));
    expect(root.dataset.scheme).toBe("dark");
    expect(root.dataset.accent).toBe("red");
  });
});

describe("applyEntryLook", () => {
  it("uses the default scheme while macOS is light and nothing is remembered", () => {
    installMatchMedia(false);
    applyEntryLook();
    expect(root.dataset.scheme).toBe("default");
  });

  it("uses the dark scheme while macOS is dark and nothing is remembered", () => {
    installMatchMedia(true);
    applyEntryLook();
    expect(root.dataset.scheme).toBe("dark");
  });

  it("follows the macOS accent when nothing is remembered", () => {
    installMatchMedia(false);
    applyEntryLook();
    expect(root.dataset.accent).toBe("system");
  });

  it("paints the look a window remembered", () => {
    installMatchMedia(true);
    renderHook(() => useLook(lookOf(split))).unmount();
    delete root.dataset.scheme;
    delete root.dataset.accent;
    applyEntryLook();
    expect(root.dataset.scheme).toBe("light");
    expect(root.dataset.accent).toBe("teal");
  });
});
