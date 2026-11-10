import { afterEach, describe, expect, it } from "vitest";
import { motionMs } from "./motion";

describe("motionMs", () => {
  afterEach(() => document.documentElement.style.removeProperty("--motion-base"));

  it.each([
    ["120ms", 120],
    ["0.2s", 200],
    [" 250ms ", 250],
    ["0ms", 0],
    ["fast", 0],
    ["", 0],
  ])("reads %j as %d ms", (value, expected) => {
    document.documentElement.style.setProperty("--motion-base", value);
    expect(motionMs("--motion-base")).toBe(expected);
  });

  it("is 0 when the token is not set", () => {
    expect(motionMs("--motion-slow")).toBe(0);
  });
});
