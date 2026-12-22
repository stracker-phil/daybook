/// <reference types="node" />
import { join, sep } from "node:path";
import { readSources, tauriImportOffenders } from "@burrow/ui/testing";
import { describe, expect, it } from "vitest";

const srcDir = join(process.cwd(), "src");
const inSrc = (path: string) => path.slice(srcDir.length).split(sep).join("/");

const isNonProduction = (path: string) => {
  const rel = inSrc(path);
  return (
    /\.test\./.test(rel) ||
    rel.startsWith("/test/") ||
    rel === "/test-setup.ts" ||
    /\.gen\.ts$/.test(rel) ||
    /\.d\.ts$/.test(rel)
  );
};

const files = readSources(srcDir, {
  extensions: [".ts", ".tsx"],
  skip: isNonProduction,
});

describe("module boundaries", () => {
  it("finds the sources it checks", () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files.map(({ path }) => inSrc(path))).toContain("/api/index.ts");
  });

  it("keeps Tauri imports in src/api/index.ts and src/<module>/api.ts", () => {
    const allowed = (path: string) => inSrc(path) === "/api/index.ts" || /^\/[^/]+\/api\.ts$/.test(inSrc(path));
    expect(tauriImportOffenders(files, allowed)).toEqual([]);
  });
});
