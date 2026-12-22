import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { rememberAppearance, rememberedAppearance } from "@burrow/ui";
import { useRailTheme } from "./railLook";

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
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

describe("useRailTheme", () => {
  it.each(["light", "dark"] as const)("sets the %s scheme whatever macOS is in", (theme) => {
    installMatchMedia(theme === "light");
    renderHook(() => useRailTheme(theme, "teal"));
    expect(root.dataset.scheme).toBe(theme);
  });

  it("sets the accent", () => {
    installMatchMedia(false);
    renderHook(() => useRailTheme("light", "teal"));
    expect(root.dataset.accent).toBe("teal");
  });

  it.each([
    [false, "light"],
    [true, "dark"],
  ])("follows macOS for the system theme (dark: %s)", (dark, scheme) => {
    installMatchMedia(dark);
    renderHook(() => useRailTheme("system", "teal"));
    expect(root.dataset.scheme).toBe(scheme);
  });

  it("follows a macOS change while the theme is system", () => {
    const system = installMatchMedia(false);
    renderHook(() => useRailTheme("system", "teal"));
    act(() => system.switchTo(true));
    expect(root.dataset.scheme).toBe("dark");
  });

  it("uses the system theme and accent until the settings load", () => {
    installMatchMedia(true);
    renderHook(() => useRailTheme(undefined, undefined));
    expect(root.dataset.scheme).toBe("dark");
    expect(root.dataset.accent).toBe("system");
  });

  it("applies a changed theme and accent", () => {
    installMatchMedia(false);
    const { rerender } = renderHook(({ theme, accent }) => useRailTheme(theme, accent), {
      initialProps: { theme: "light" as "light" | "dark", accent: "teal" },
    });
    rerender({ theme: "dark", accent: "red" });
    expect(root.dataset.scheme).toBe("dark");
    expect(root.dataset.accent).toBe("red");
  });

  it("leaves the look remembered for the next window unchanged", () => {
    installMatchMedia(false);
    rememberAppearance({ light: "default", dark: "dark" }, "purple");
    renderHook(() => useRailTheme("light", "teal"));
    expect(rememberedAppearance()).toEqual({ scheme: { light: "default", dark: "dark" }, accent: "purple" });
  });

  it("remembers nothing when no look was stored", () => {
    installMatchMedia(false);
    renderHook(() => useRailTheme("dark", "teal"));
    expect(rememberedAppearance()).toBeNull();
  });
});
