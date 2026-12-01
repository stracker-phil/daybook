import { describe, expect, it } from "vitest";
import { quickLink } from "../../../test/links";
import { draftOf, draftProblem, linkOf, newDraft, showing, toggled, type LinkDraft } from "./linkDraft";

const draft = (patch: Partial<LinkDraft> = {}): LinkDraft => ({ ...newDraft({ target: "https://example.com/board" }), ...patch });
const NO_CURRENT = { context: null, project: null };

describe("draftOf", () => {
  it("shows a pinned link without rules as Always", () => {
    expect(draftOf(quickLink({ target: "https://example.com/a", pinned: true })).show).toBe("always");
  });

  it("shows an unpinned link without rules as Only under More", () => {
    expect(draftOf(quickLink({ pinned: false })).show).toBe("more");
  });

  it.each([
    ["contexts", { contexts: ["work"] }],
    ["projects", { projects: ["Oscorp"] }],
    ["days", { days: [1] }],
    ["a time", { time: { from: 540, to: 720 } }],
    ["a meeting", { event: "Weekly" }],
  ])("shows a link with %s as When…", (_, patch) => {
    expect(draftOf(quickLink({ ...patch, pinned: false })).show).toBe("when");
  });

  it("reads every rule of a link into the draft, the time as clock text", () => {
    const link = quickLink({
      title: "Standup",
      target: "https://example.com/standup",
      contexts: ["work"],
      projects: ["Oscorp"],
      days: [1, 5],
      time: { from: 9 * 60 + 5, to: 12 * 60 },
      event: "Weekly",
      eventWindow: "before",
      leadMinutes: 10,
    });
    expect(draftOf(link)).toEqual({
      title: "Standup",
      target: "https://example.com/standup",
      show: "when",
      contexts: ["work"],
      projects: ["Oscorp"],
      days: [1, 5],
      timed: true,
      from: "09:05",
      to: "12:00",
      event: "Weekly",
      eventWindow: "before",
      leadMinutes: "10",
    });
  });

  it("starts unset rules empty, untimed, with a working day as the time to choose", () => {
    expect(draftOf(quickLink())).toMatchObject({ contexts: [], projects: [], days: [], timed: false, from: "09:00", to: "17:00", event: "", eventWindow: "until_end", leadMinutes: "15" });
  });
});

describe("newDraft", () => {
  it("starts empty and always shown, with the seed's title and target", () => {
    expect(newDraft({})).toMatchObject({ title: "", target: "", show: "always" });
    expect(newDraft({ title: "Handbook" })).toMatchObject({ title: "Handbook", target: "" });
    expect(newDraft({ target: "https://example.com/h" })).toMatchObject({ title: "", target: "https://example.com/h" });
  });
});

describe("linkOf", () => {
  it("trims the title and the target", () => {
    const link = linkOf(draft({ title: "  Wiki ", target: " https://example.com/wiki  " }));
    expect(link).toMatchObject({ title: "Wiki", target: "https://example.com/wiki" });
  });

  it("makes an Always link pinned and an Only under More link unpinned, both without rules", () => {
    const rules = { contexts: ["work"], days: [1], event: "Weekly" };
    expect(linkOf(draft({ show: "always", ...rules }))).toEqual(quickLink({ target: "https://example.com/board", pinned: true }));
    expect(linkOf(draft({ show: "more", ...rules }))).toEqual(quickLink({ target: "https://example.com/board", pinned: false }));
  });

  it("makes a When… link from its rules: days sorted, the time in minutes, the meeting trimmed", () => {
    const link = linkOf(
      draft({ show: "when", contexts: ["work"], projects: ["Oscorp"], days: [5, 1], timed: true, from: "09:00", to: "12:30", event: " Weekly ", eventWindow: "before", leadMinutes: "10" }),
      quickLink({ pinned: false }),
    );
    expect(link).toEqual(
      quickLink({
        target: "https://example.com/board",
        contexts: ["work"],
        projects: ["Oscorp"],
        days: [1, 5],
        time: { from: 540, to: 750 },
        event: "Weekly",
        eventWindow: "before",
        leadMinutes: 10,
        pinned: false,
      }),
    );
  });

  it("leaves the rules a When… link does not set as null", () => {
    const link = linkOf(draft({ show: "when", days: [2] }));
    expect(link).toMatchObject({ contexts: null, projects: null, time: null, event: null });
  });

  it("treats all seven days as no day rule", () => {
    expect(linkOf(draft({ show: "when", contexts: ["work"], days: [0, 1, 2, 3, 4, 5, 6] })).days).toBeNull();
  });

  it("drops the time when Between is off or the time does not end after it starts", () => {
    expect(linkOf(draft({ show: "when", days: [1], timed: false })).time).toBeNull();
    expect(linkOf(draft({ show: "when", days: [1], timed: true, from: "12:00", to: "12:00" })).time).toBeNull();
    expect(linkOf(draft({ show: "when", days: [1], timed: true, from: "12:00", to: "nope" })).time).toBeNull();
  });

  it.each(["0", "-3", "", "abc"])("falls back to 15 minutes before a meeting for %j", (minutes) => {
    expect(linkOf(draft({ show: "when", event: "Weekly", leadMinutes: minutes })).leadMinutes).toBe(15);
  });

  it("keeps the pinned flag of the link it edits for a When… link, and pins a new one", () => {
    const when = draft({ show: "when", days: [1] });
    expect(linkOf(when, quickLink({ pinned: false })).pinned).toBe(false);
    expect(linkOf(when).pinned).toBe(true);
  });
});

describe("draftProblem", () => {
  it.each(["", "   "])("asks for a URL or a vault path when the target is %j", (target) => {
    expect(draftProblem(draft({ target }))).toBe("Enter a URL or a vault path");
  });

  it.each(["always", "more"] as const)("finds no problem with a target under %s", (show) => {
    expect(draftProblem(draft({ show }))).toBeNull();
  });

  it("asks for at least one rule under When… without any", () => {
    expect(draftProblem(draft({ show: "when" }))).toBe("Pick at least one rule");
  });

  it("finds no problem under When… with one rule", () => {
    expect(draftProblem(draft({ show: "when", days: [3] }))).toBeNull();
  });

  it.each([
    ["ends before it starts", "17:00", "09:00"],
    ["ends when it starts", "09:00", "09:00"],
    ["is not a time", "09:00", ""],
  ])("says the time has to end after it starts when it %s", (_, from, to) => {
    expect(draftProblem(draft({ show: "when", days: [1], timed: true, from, to }))).toBe("The time has to end after it starts");
  });

  it("ignores the time while Between is off", () => {
    expect(draftProblem(draft({ show: "when", days: [1], timed: false, from: "17:00", to: "09:00" }))).toBeNull();
  });
});

describe("showing", () => {
  it("only switches the mode for Always and Only under More", () => {
    const before = draft({ show: "when", days: [1] });
    expect(showing(before, "more", { context: "work", project: "Oscorp" }, ["Oscorp"])).toEqual({ ...before, show: "more" });
  });

  it("starts When… with the current context and project", () => {
    const next = showing(draft(), "when", { context: "work", project: "Oscorp" }, ["Internal", "Oscorp"]);
    expect(next).toMatchObject({ show: "when", contexts: ["work"], projects: ["Oscorp"] });
  });

  it("matches the current project by name regardless of case, and uses the name as listed", () => {
    expect(showing(draft(), "when", { context: null, project: "oscorp" }, ["Oscorp"]).projects).toEqual(["Oscorp"]);
  });

  it("leaves out a current project that is not a known project and an absent context", () => {
    const next = showing(draft(), "when", { context: null, project: "Elsewhere" }, ["Oscorp"]);
    expect(next).toMatchObject({ contexts: [], projects: [] });
  });

  it("keeps the rules a link already has instead of adding the current ones", () => {
    const next = showing(draft({ show: "always", days: [1] }), "when", { context: "work", project: "Oscorp" }, ["Oscorp"]);
    expect(next).toMatchObject({ show: "when", days: [1], contexts: [], projects: [] });
  });

  it("starts with nothing without a current context or project", () => {
    expect(showing(draft(), "when", NO_CURRENT, ["Oscorp"])).toMatchObject({ contexts: [], projects: [] });
  });
});

describe("toggled", () => {
  it("adds an item that is not in the list and removes one that is", () => {
    expect(toggled([1, 2], 3)).toEqual([1, 2, 3]);
    expect(toggled([1, 2, 3], 2)).toEqual([1, 3]);
  });
});
