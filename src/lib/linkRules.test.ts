import { describe, expect, it } from "vitest";
import { quickLink } from "../test/links";
import { clockTime, hasRules, minutesOf, orNull, ruleSummary } from "./linkRules";

const CONTEXTS = [
  { id: "work", title: "Work" },
  { id: "private", title: "Private" },
];

describe("clockTime", () => {
  it.each([
    [0, "00:00"],
    [65, "01:05"],
    [9 * 60, "09:00"],
    [23 * 60 + 59, "23:59"],
  ])("writes %i minutes as %s", (minutes, text) => {
    expect(clockTime(minutes)).toBe(text);
  });
});

describe("minutesOf", () => {
  it.each([
    ["00:00", 0],
    ["09:05", 545],
    ["9:05", 545],
    ["23:59", 1439],
  ])("reads %s as %i minutes", (text, minutes) => {
    expect(minutesOf(text)).toBe(minutes);
  });

  it.each(["", "9", "09:5", "09:05:00", "nine", "09-05"])("reads %j as no time", (text) => {
    expect(minutesOf(text)).toBeNull();
  });
});

describe("orNull", () => {
  it("turns an empty list into null and keeps any other", () => {
    expect(orNull([])).toBeNull();
    expect(orNull([1])).toEqual([1]);
  });
});

describe("hasRules", () => {
  it("is false for a link without a rule", () => {
    expect(hasRules(quickLink())).toBe(false);
  });

  it.each([
    ["contexts", { contexts: ["work"] }],
    ["projects", { projects: ["Oscorp"] }],
    ["days", { days: [0] }],
    ["a time", { time: { from: 0, to: 60 } }],
    ["a meeting", { event: "Weekly" }],
  ])("is true for a link with %s", (_, patch) => {
    expect(hasRules(quickLink(patch))).toBe(true);
  });
});

describe("ruleSummary", () => {
  it("is empty without a rule", () => {
    expect(ruleSummary(quickLink(), CONTEXTS)).toBe("");
  });

  it("lists context names, projects, days Monday first, the time and the meeting, in that order", () => {
    const link = quickLink({
      contexts: ["private", "work"],
      projects: ["Oscorp", "Internal"],
      days: [0, 5, 1],
      time: { from: 9 * 60, to: 12 * 60 + 30 },
      event: "Weekly",
    });
    expect(ruleSummary(link, CONTEXTS)).toBe("Work, Private | Oscorp, Internal | Mo, Fr, Su | 09:00–12:30 | 🗓️ Weekly");
  });

  it("leaves out the rules that are not set", () => {
    expect(ruleSummary(quickLink({ days: [2], event: "Weekly" }), CONTEXTS)).toBe("Tu | 🗓️ Weekly");
  });

  it("leaves out a context that is no longer set up", () => {
    expect(ruleSummary(quickLink({ contexts: ["gone"], days: [3] }), CONTEXTS)).toBe("We");
  });
});
