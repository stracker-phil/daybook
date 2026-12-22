/// <reference types="node" />
import { join, relative } from "node:path";
import { readSources, scrollRuleProblemsIn } from "@burrow/ui/testing";
import { describe, expect, it } from "vitest";

const sheets = readSources(join(process.cwd(), "src"), { extensions: [".css"] });

describe("scroll rules", () => {
  it.each(sheets.map((sheet) => [relative(process.cwd(), sheet.path), sheet] as const))("%s follows the family's scroll rule", (_file, sheet) => {
    expect(scrollRuleProblemsIn([sheet])).toEqual([]);
  });
});
