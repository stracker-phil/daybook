import { describe, expect, it } from "vitest";

import { accentColor } from "./Accent";

describe("accentColor", () => {
  it.each([
    [0, "0.36"],
    [3, "0.54"],
    [5, "0.66"],
  ])("gives shade %i the lightness %s of the accent's hue", (shade, lightness) => {
    expect(accentColor("blue", shade)).toBe(`oklch(from var(--accent-hue-blue, var(--text-muted)) ${lightness} c h)`);
  });

  it("falls back to the muted text colour through the variable for an accent without a hue", () => {
    expect(accentColor("no-such-accent", 2)).toContain("var(--accent-hue-no-such-accent, var(--text-muted))");
  });
});
