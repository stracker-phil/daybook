/// <reference types="node" />
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ACCENTS } from "../api";
import { contrastRatio, hexToRgb, over, type Rgb } from "@burrow/ui";
import { oklchToRgb, rgbToOklch } from "./oklch";

const read = (name: string) => readFileSync(resolve(process.cwd(), "src/styles/palettes", `${name}.css`), "utf8");

function tokens(name: string): Record<string, string> {
  const text = read(name).replace(/\/\*[\s\S]*?\*\//g, "");
  return Object.fromEntries([...text.matchAll(/^\s*(--[\w-]+)\s*:\s*([^;]+);/gm)].map((m) => [m[1], m[2].trim()]));
}

const TINT = /^oklch\(from var\(--app-hue\)\s+(\d*\.?\d+)\s+calc\(c \* (\d*\.?\d+)\)\s+h\)$/i;

/** CSS `oklch(from hue L calc(c * p) h)`: lightness L, p times the app hue's chroma, the app hue's hue. */
function tintOklch(appHue: Rgb, lightness: number, chromaFactor: number): Rgb {
  const [, C, H] = rgbToOklch(appHue);
  return oklchToRgb(lightness, C * chromaFactor, H);
}

/** A palette token as sRGB: a hex literal, or a tint of `--app-hue` of the paired content palette. */
const rgb = (t: Record<string, string>, name: string, appHue?: Rgb): Rgb => {
  const tint = TINT.exec(t[name] ?? "");
  if (tint) {
    expect(appHue, `${name} needs the content palette's --app-hue`).toBeDefined();
    return tintOklch(appHue as Rgb, Number(tint[1]), Number(tint[2]));
  }
  expect(t[name], name).toMatch(/^#[0-9a-f]{6}$/i);
  return hexToRgb(t[name]);
};

/** The grey of a tint's lightness: what the surface would be without the app hue. */
const neutralOf = (value: string): Rgb => oklchToRgb(Number(TINT.exec(value)![1]), 0, 0);

describe("contrast math", () => {
  it("is 21 for black on white and 1 for equal colors", () => {
    expect(contrastRatio([0, 0, 0], [1, 1, 1])).toBeCloseTo(21, 5);
    expect(contrastRatio([1, 1, 1], [0, 0, 0])).toBeCloseTo(21, 5);
    expect(contrastRatio([0.4, 0.5, 0.6], [0.4, 0.5, 0.6])).toBeCloseTo(1, 5);
  });

  it.each(["#b9530f", "#1f6fbf", "#f2857a", "#6b6863"])("round-trips %s through OKLCH", (hex) => {
    const original = hexToRgb(hex);
    const [L, C, H] = rgbToOklch(original);
    oklchToRgb(L, C, H).forEach((channel, i) => expect(channel).toBeCloseTo(original[i], 3));
  });

  it("puts white at OKLCH lightness 1 and black at 0", () => {
    expect(rgbToOklch([1, 1, 1])[0]).toBeCloseTo(1, 3);
    expect(rgbToOklch([0, 0, 0])[0]).toBeCloseTo(0, 3);
  });

  it("composites a color over a background by alpha", () => {
    expect(over([1, 1, 1], 0.5, [0, 0, 0])).toEqual([0.5, 0.5, 0.5]);
  });
});

// theme.css derives --text-on-accent from the hue's OKLCH lightness: white below 0.69, near-black (L 0.2) above.
const ON_ACCENT_THRESHOLD = 0.69;
const WHITE: Rgb = [1, 1, 1];
const NEAR_BLACK = oklchToRgb(0.2, 0, 0);
const onHue = (hue: Rgb): Rgb => (rgbToOklch(hue)[0] < ON_ACCENT_THRESHOLD ? WHITE : NEAR_BLACK);
const HUES = [...ACCENTS, "green"] as const;
const hueToken = (accent: string) => (accent === "green" ? "--a-green" : `--accent-hue-${accent}`);

describe.each(["content-light", "content-dark"])("%s palette", (name) => {
  const t = tokens(name);
  const bg = rgb(t, "--panel-bg");
  it.each(HUES)("reads text on the %s hue at 3:1 in the colour theme.css derives", (accent) => {
    const hue = rgb(t, hueToken(accent));
    expect(contrastRatio(onHue(hue), hue)).toBeGreaterThanOrEqual(3);
  });

  it("keeps the on-light-hue mark readable on gold, where white would fall below 3:1", () => {
    const gold = rgb(t, "--accent-hue-gold");
    expect(rgb(t, "--on-hue")).toEqual(WHITE);
    expect(contrastRatio(rgb(t, "--on-light-hue"), gold)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(WHITE, gold)).toBeLessThan(3);
  });

  it("reads the heading colour (gold capped at --accent-text-max-l) at 3:1 on the background", () => {
    const [L, C, H] = rgbToOklch(rgb(t, "--accent-hue-gold"));
    const capped = oklchToRgb(Math.min(L, Number(t["--accent-text-max-l"])), C, H).map((c) =>
      Math.min(1, Math.max(0, c)),
    ) as Rgb;
    expect(contrastRatio(capped, bg)).toBeGreaterThanOrEqual(3);
  });

  it("keeps secondary text (--text-secondary) at 4.5:1 and muted text (--text-muted) at 3:1 on the background", () => {
    const text = rgb(t, "--text");
    expect(contrastRatio(over(text, 0.68, bg), bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(over(text, 0.52, bg), bg)).toBeGreaterThanOrEqual(3);
  });

  it("keeps the Settings page list's text (--text, secondary at 68%) at 4.5:1 on the tinted --settings-nav-bg", () => {
    const nav = rgb(t, "--settings-nav-bg", rgb(t, "--app-hue"));
    const text = rgb(t, "--text");
    expect(contrastRatio(text, nav)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(over(text, 0.68, nav), nav)).toBeGreaterThanOrEqual(4.5);
  });

  it("tints --settings-nav-bg away from its neutral base", () => {
    const nav = rgb(t, "--settings-nav-bg", rgb(t, "--app-hue"));
    expect(nav).not.toEqual(neutralOf(t["--settings-nav-bg"]));
  });
});

// The dark sidebar serves the Default scheme (content-light's app hue) and the Dark scheme (content-dark's).
describe.each([
  ["sidebar-light", "content-light"],
  ["sidebar-dark", "content-light"],
  ["sidebar-dark", "content-dark"],
])("%s palette with the %s app hue", (name, content) => {
  const t = tokens(name);
  const hues = tokens(content);
  const toneHues = tokens(name === "sidebar-dark" ? "content-dark" : "content-light");
  const appHue = rgb(hues, "--app-hue");
  const bg = rgb(t, "--sidebar-bg", appHue);

  it.each(["--sidebar-text", "--sidebar-muted"])("keeps %s at 4.5:1 on the sidebar", (token) => {
    expect(contrastRatio(rgb(t, token), bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("tints the sidebar away from its neutral base", () => {
    expect(bg).not.toEqual(neutralOf(t["--sidebar-bg"]));
  });

  // Only the dark sidebar carries hues as fills and marks; the light one's grey is too close to the light hues.
  it.runIf(name === "sidebar-dark").each(HUES)("keeps its tone's %s hue at 3:1 on the sidebar", (accent) => {
    expect(contrastRatio(rgb(toneHues, hueToken(accent)), bg)).toBeGreaterThanOrEqual(3);
  });
});

describe("tint resolution", () => {
  it("keeps the given lightness and the app hue's hue, and scales its chroma", () => {
    const hue = hexToRgb("#af52de");
    const [L, C, H] = rgbToOklch(tintOklch(hue, 0.5, 0.5));
    expect(L).toBeCloseTo(0.5, 2);
    expect(C).toBeCloseTo(rgbToOklch(hue)[1] * 0.5, 2);
    expect(H).toBeCloseTo(rgbToOklch(hue)[2], 0);
  });
});
