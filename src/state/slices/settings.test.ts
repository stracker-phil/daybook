import { bindingOf, setBindingOverrides, shownToasts } from "@burrow/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api } from "../../api";
import { installCommands } from "../../commands";
import { settings } from "../../test/settings";
import { resetStore, useStore } from "../store";

const mocked = vi.mocked(api, true);

describe("settings slice", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setBindingOverrides({});
    resetStore({ settings: settings({ launchAtLogin: false }) });
  });

  describe("loadSettings", () => {
    it("gives the page commands the saved key overrides", async () => {
      installCommands("main");
      mocked.getKeybindings.mockResolvedValue({ "sidebar.toggle": "Mod+Shift+J" });

      await useStore.getState().loadSettings();

      expect(bindingOf("sidebar.toggle")).toBe("Mod+Shift+J");
    });
  });

  describe("setLaunchAtLogin", () => {
    it("resolves the new state and takes it into the settings", async () => {
      mocked.autostartSet.mockResolvedValue(true);

      await expect(useStore.getState().setLaunchAtLogin(true)).resolves.toBe(true);

      expect(useStore.getState().settings?.launchAtLogin).toBe(true);
    });

    it("resolves null, keeps the settings and toasts the reason when it fails", async () => {
      mocked.autostartSet.mockRejectedValue({ kind: "io", message: "Not allowed", code: null });

      await expect(useStore.getState().setLaunchAtLogin(true)).resolves.toBeNull();

      expect(useStore.getState().settings?.launchAtLogin).toBe(false);
      expect(shownToasts()[0]).toMatchObject({ kind: "error", message: "Could not change launch at login: Not allowed" });
    });
  });
});
