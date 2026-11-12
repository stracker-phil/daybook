import { afterEach, describe, expect, it, vi } from "vitest";
import { type MotionToken, motionMs } from "./motion";

const TOKENS: MotionToken[] = ["--motion-fast", "--motion-base", "--motion-slow", "--motion-highlight"];

function setMotion(tokens: Partial<Record<MotionToken, string>>) {
  for (const [name, value] of Object.entries(tokens)) document.documentElement.style.setProperty(name, value);
}

afterEach(() => {
  for (const token of TOKENS) document.documentElement.style.removeProperty(token);
  vi.useRealTimers();
});

describe("motionMs", () => {
  it.each([
    ["120ms", 120],
    ["0.2s", 200],
    [" 250ms ", 250],
    ["0ms", 0],
    ["fast", 0],
    ["", 0],
  ])("reads %j as %d ms", (value, expected) => {
    setMotion({ "--motion-base": value });
    expect(motionMs("--motion-base")).toBe(expected);
  });

  it("is 0 when the token is not set", () => {
    expect(motionMs("--motion-slow")).toBe(0);
  });
});
