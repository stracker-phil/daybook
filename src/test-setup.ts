import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { installDomStubs, resetWindowState } from "@burrow/ui/testing";

afterEach(() => {
  cleanup();
  resetWindowState();
});

// The core install (scopes and settings pages), imported lazily so a test file's `vi.mock("../api")` is already in place when the store loads.
beforeEach(async () => {
  const { registerCoreScopes } = await import("./commands");
  const { registerCoreSettingsPages } = await import("./components/settings/pages");
  registerCoreScopes();
  registerCoreSettingsPages();
});

installDomStubs();
