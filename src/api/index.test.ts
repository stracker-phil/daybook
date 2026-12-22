import { describe, expect, it } from "vitest";
import { toAppError } from "./index";

describe("toAppError", () => {
  it.each(["io", "invalidInput", "notFound", "network", "cancelled", "timetrackerNotRunning", "timetrackerRefused", "timetrackerMissing"])(
    "passes an error of the known kind %s through",
    (kind) => {
      const error = { kind, message: "Nope", field: { path: "name", message: "is empty" } };
      expect(toAppError(error)).toEqual(error);
    },
  );

  it.each(["invalid_input", "not_found", "timetracker_not_running"])("falls back to an io error for the old snake_case kind %s", (kind) => {
    expect(toAppError({ kind, message: "Nope" })).toEqual({ kind: "io", message: "Nope" });
  });

  it.each([
    ["a string", "boom", "boom"],
    ["an Error", new Error("disk full"), "disk full"],
    ["an object with an unknown kind", { kind: "mystery", message: "odd" }, "odd"],
    ["an object without a message", { kind: "io" }, "[object Object]"],
    ["null", null, "null"],
  ])("wraps %s as an io error", (_name, input, message) => {
    expect(toAppError(input)).toEqual({ kind: "io", message });
  });
});
