import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MotionToken, motionMs, useFlash } from "./motion";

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

describe("useFlash", () => {
  const render = (value: string) => renderHook(({ value }) => useFlash(value), { initialProps: { value } });

  const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

  beforeEach(() => {
    setMotion({ "--motion-highlight": "900ms" });
    vi.useFakeTimers();
  });

  it("does not flash on mount", () => {
    const { result } = render("2026-10-28T10:00:00.000Z");
    advance(2000);

    expect(result.current).toBe(false);
  });

  it("does not flash when it re-renders with the same value", () => {
    const { result, rerender } = render("2026-10-28T10:00:00.000Z");

    rerender({ value: "2026-10-28T10:00:00.000Z" });

    expect(result.current).toBe(false);
  });

  it("flashes when the value changes and stops after the highlight time", () => {
    const { result, rerender } = render("2026-10-28T10:00:00.000Z");

    rerender({ value: "2026-10-28T11:00:00.000Z" });

    expect(result.current).toBe(true);
    advance(899);
    expect(result.current).toBe(true);
    advance(1);
    expect(result.current).toBe(false);
  });

  it("keeps flashing when the value changes again and ends one highlight time after the latest change", () => {
    const { result, rerender } = render("2026-10-28T10:00:00.000Z");
    rerender({ value: "2026-10-28T11:00:00.000Z" });
    advance(600);

    rerender({ value: "2026-10-28T12:00:00.000Z" });

    advance(899);
    expect(result.current).toBe(true);
    advance(1);
    expect(result.current).toBe(false);
  });
});
