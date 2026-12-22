/// <reference types="node" />
import { join, sep } from "node:path";
import { accentHueTokens, PALETTE_TOKENS } from "@burrow/ui";
import { colorLiteralProblems, colorLiterals, customProperties, paletteProblems, readSources } from "@burrow/ui/testing";
import { describe, expect, it } from "vitest";
import { ACCENTS } from "../api";

const srcDir = join(process.cwd(), "src");
const palettesDir = join(srcDir, "styles", "palettes") + sep;

const all = readSources(srcDir);
const paletteFiles = all.filter(({ path }) => path.startsWith(palettesDir));
const scanned = all.filter(({ path }) => !path.startsWith(palettesDir) && !/\.test\.tsx?$/.test(path) && !path.endsWith("types.gen.ts"));

const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");

const paletteFile = (name: string) => {
  const found = paletteFiles.find(({ path }) => path.endsWith(`${sep}${name}.css`));
  if (!found) throw new Error(`missing palette ${name}`);
  return found;
};
const palette = (name: string) => paletteFile(name).text;

describe("color literals", () => {
  it("live only in the palette files", () => {
    expect(colorLiteralProblems(scanned)).toEqual([]);
  });

  it("scan sees the stylesheets and flags a literal", () => {
    expect(scanned.filter(({ path }) => path.endsWith(".css")).length).toBeGreaterThan(1);
    expect(scanned.length).toBeGreaterThan(10);
    expect(colorLiterals("a.css", "color: #fa8d3e;")).toHaveLength(1);
    expect(colorLiterals("a.ts", 'const c = "#fa8d3e";')).toHaveLength(1);
    expect(colorLiterals("a.css", "box-shadow: 0 0 4px rgba(0, 0, 0, 0.2)")).toHaveLength(1);
    expect(colorLiterals("a.css", "background: transparent; color: currentColor")).toEqual([]);
    expect(colorLiterals("a.ts", 'label: "Order #4711"')).toEqual([]);
  });
});

const selectorsOf = (source: string): string[] =>
  [...stripComments(source).matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(",").map((s) => s.trim()));

describe("palette files", () => {
  it("include the light and the dark content palette", () => {
    const files = paletteFiles.map(({ path }) => path.slice(palettesDir.length));
    expect(files).toEqual(expect.arrayContaining(["content-dark.css", "content-light.css"]));
  });

  it.each([
    ["light", ["content-light", "sidebar-light"]],
    ["dark", ["content-dark", "sidebar-dark"]],
  ])("the %s scheme's palettes together define every token of Burrow's palette contract", (_scheme, names) => {
    const defined = names.flatMap((name) => customProperties(palette(name)));
    expect(defined).toEqual(expect.arrayContaining([...PALETTE_TOKENS]));
  });

  it.each(["content-light", "content-dark"])("%s defines the hue of every accent", (name) => {
    expect(customProperties(palette(name))).toEqual(expect.arrayContaining(accentHueTokens(ACCENTS)));
  });

  it("key the light content palette on the default and light schemes", () => {
    const selectors = selectorsOf(palette("content-light"));
    expect(selectors).toEqual(expect.arrayContaining(['[data-scheme="default"]', '[data-scheme="light"]']));
    expect(selectors).not.toContain('[data-scheme="dark"]');
  });

  it("key the dark content palette on the dark scheme", () => {
    const selectors = selectorsOf(palette("content-dark"));
    expect(selectors).toContain('[data-scheme="dark"]');
    expect(selectors).not.toContain('[data-scheme="default"]');
    expect(selectors).not.toContain('[data-scheme="light"]');
  });

  it("leave no stylesheet or script on the old data-content and data-sidebar attributes", () => {
    const offenders = [...paletteFiles, ...scanned]
      .filter(({ path, text }) => /data-(?:content|sidebar)|dataset\.(?:content|sidebar)/.test(path.endsWith(".css") ? stripComments(text) : text))
      .map(({ path }) => path);
    expect(offenders).toEqual([]);
  });

  it("give both content palettes the same custom properties", () => {
    expect(customProperties(palette("content-light")).length).toBeGreaterThan(0);
    expect(paletteProblems([paletteFile("content-light"), paletteFile("content-dark")], [])).toEqual([]);
  });

  it("give both sidebar palettes the same custom properties", () => {
    expect(customProperties(palette("sidebar-light")).length).toBeGreaterThan(0);
    expect(paletteProblems([paletteFile("sidebar-light"), paletteFile("sidebar-dark")], [])).toEqual([]);
  });

  it.each(["sidebar-light", "sidebar-dark"])("%s defines the sidebar surface and text tokens", (name) => {
    expect(customProperties(palette(name))).toEqual(
      expect.arrayContaining(["--sidebar-bg", "--sidebar-text", "--sidebar-muted", "--sidebar-hover", "--sidebar-selected", "--sidebar-line"]),
    );
  });
});
