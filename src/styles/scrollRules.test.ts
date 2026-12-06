/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { scrollRuleProblems } from "@burrow/ui";
import { describe, expect, it } from "vitest";

const root = join(process.cwd(), "src");

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return cssFiles(path);
    return entry.name.endsWith(".css") ? [path] : [];
  });
}

describe("scroll rules", () => {
  it.each(cssFiles(root).map((path) => relative(process.cwd(), path)))("%s follows the family's scroll rule", (file) => {
    expect(scrollRuleProblems(readFileSync(join(process.cwd(), file), "utf8"), file)).toEqual([]);
  });
});
