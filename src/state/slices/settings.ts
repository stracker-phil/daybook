import { setBindingOverrides, toast, type ShortcutEdit } from "@burrow/ui";
import { api, type Keybindings, type Settings } from "../../api";
import { attempt, fail, refusalOf } from "../requests";
import type { Slice } from "../store";

export interface SettingsSlice {
  settings: Settings | null;
  keybindings: Keybindings;
  loadSettings: () => Promise<void>;
  /** Takes settings Rust saved elsewhere (`settings_changed`). */
  applySettings: (settings: Settings) => void;
  /** Saves the parts in `patch`; `quiet` skips the toast, for settings that apply as they change. */
  saveSettings: (patch: Partial<Settings>, opts?: { quiet?: boolean }) => Promise<void>;
  /** Saves quietly for a Settings field's commit: resolves to Rust's message for a value it refuses, which stays
   *  under the field, or `null` once saved; any other failure is toasted and named under the field too. */
  commitSettings: (patch: Partial<Settings>) => Promise<string | null>;
  editKeybinding: (edit: ShortcutEdit) => Promise<void>;
  /** Takes shortcut overrides saved in another window (`keybindings_changed`). */
  applyKeybindings: (bindings: Keybindings) => void;
  /** Turns launch at login on or off; resolves whether it is on now, or `null` when it failed (toasted). */
  setLaunchAtLogin: (enabled: boolean) => Promise<boolean | null>;
}

export const settingsSlice: Slice<SettingsSlice> = {
  create: (set, get) => ({
    settings: null,
    keybindings: {},

    async loadSettings() {
      try {
        const [settings, keybindings] = await Promise.all([api.getSettings(), api.getKeybindings().catch(() => ({}))]);
        set({ settings, keybindings });
        setBindingOverrides(keybindings);
      } catch (e) {
        fail(e, "Could not load settings");
      }
    },

    applySettings(settings) {
      set({ settings });
    },

    async saveSettings(patch, opts) {
      try {
        set({ settings: await api.updateSettings(patch) });
        if (!opts?.quiet) toast("success", "Settings saved");
      } catch (e) {
        fail(e, "Could not save settings");
      }
    },

    async commitSettings(patch) {
      try {
        set({ settings: await api.updateSettings(patch) });
        return null;
      } catch (e) {
        return refusalOf(e, "Could not save settings");
      }
    },

    async setLaunchAtLogin(enabled) {
      const launchAtLogin = await attempt(api.autostartSet(enabled), "Could not change launch at login");
      const settings = get().settings;
      if (launchAtLogin !== null && settings) set({ settings: { ...settings, launchAtLogin } });
      return launchAtLogin;
    },

    applyKeybindings(bindings) {
      set({ keybindings: bindings });
      setBindingOverrides(bindings);
    },

    async editKeybinding(edit) {
      try {
        const saved = await api.keybindingEdit(edit);
        set({ keybindings: saved });
        setBindingOverrides(saved);
      } catch (e) {
        fail(e, "Could not save shortcuts");
      }
    },
  }),
};
