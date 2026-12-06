import { RotateCcw } from "lucide-react";
import { chordLabel, KeyCaps } from "@burrow/ui";
import type { GlobalShortcut, MenuShortcut, Settings, ShortcutOverview } from "../../api";
import { findShortcutConflict, shortcutFromKeyEvent, SYSTEM_SHORTCUTS } from "../../lib/shortcuts";
import type { SettingsPageProps } from "../../registry/settingsPages";
import { Group, Row } from "./controls";
import { ShortcutRecorder } from "./ShortcutRecorder";
import { confirmReassign, SlotButton } from "./shortcutControls";
import { globalKeyChange } from "./shortcutRows";

/** `shift+cmd+k` → `⇧⌘K`; a shortcut Burrow can't read shows as stored. */
const glyphs = (shortcut: string) => chordLabel(shortcut) || shortcut;

/** The shortcut stored under `action`; `""` is none. */
const stored = (hotkeys: Settings["hotkeys"], action: string) => (hotkeys as Record<string, string>)[action] ?? "";

/** What `shortcut` would clash with that Daybook can't take it from: macOS and the app menu. */
function fixedConflict(shortcut: string, overview: ShortcutOverview) {
  const taken = [...SYSTEM_SHORTCUTS, ...overview.menu.map((key) => ({ shortcut: key.shortcut, label: key.title }))];
  return findShortcutConflict(shortcut || undefined, taken);
}

/** System-wide shortcuts, stored in `Settings.hotkeys` in Settings notation. */
export function GlobalShortcuts({ overview, s, set }: SettingsPageProps & { overview: ShortcutOverview }) {
  const record = async ({ action, title }: GlobalShortcut, shortcut: string) => {
    const change = globalKeyChange(action, shortcut, overview.global, s.hotkeys);
    if (!change) return;
    if (change.holder && !(await confirmReassign(glyphs(shortcut), title, change.holder))) return;
    set({ hotkeys: change.next });
  };
  return (
    <Group
      title="In every app"
      description={
        <>
          Global shortcuts. Click a shortcut and press the new keys; ⌫ clears it, Esc cancels.
          {!overview.registered && <> The debug build registers none; they take effect in the installed app.</>}
        </>
      }
    >
      {overview.global.map((shortcut) => {
        const { action, title, help, defaultShortcut } = shortcut;
        const value = stored(s.hotkeys, action);
        const conflict = fixedConflict(value, overview);
        return (
          <Row key={action} label={title} description={conflict ? <span className="shortcut-clash">Also used by {conflict.label}.</span> : help}>
            <div className="shortcut-control">
              <SlotButton shown={value !== defaultShortcut} label={`Reset ${title}`} title="Reset to default" onClick={() => void record(shortcut, defaultShortcut)}>
                <RotateCcw size="0.846rem" />
              </SlotButton>
              <ShortcutRecorder name={title} value={value || null} parse={shortcutFromKeyEvent} label={glyphs} onChange={(keys) => void record(shortcut, keys ?? "")} />
            </div>
          </Row>
        );
      })}
    </Group>
  );
}

/** The app menu's keys are fixed. */
export function MenuShortcuts({ menu }: { menu: MenuShortcut[] }) {
  return (
    <Group title="In every Daybook window" description="The app menu's keys; they can't be changed.">
      {menu.map((key) => (
        <Row key={`${key.command}:${key.shortcut}`} label={key.title}>
          <KeyCaps binding={key.shortcut} />
        </Row>
      ))}
    </Group>
  );
}
