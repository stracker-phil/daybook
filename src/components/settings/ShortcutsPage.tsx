import { useState } from "react";
import { RotateCcw, Search, X } from "lucide-react";
import { chordLabel, chordOfEvent, formatBinding, usePageCommands, type KeyLike, type PageCommand } from "@burrow/ui";
import { api } from "../../api";
import type { Keybindings } from "../../api";
import { useApiResult } from "../../lib/useApiResult";
import type { SettingsPageProps } from "../../registry/settingsPages";
import { useStore } from "../../state/store";
import { InsetField } from "../Field";
import { Group, Row } from "./controls";
import { GlobalShortcuts, MenuShortcuts } from "./GlobalShortcuts";
import { ShortcutRecorder } from "./ShortcutRecorder";
import { confirmReassign, SlotButton } from "./shortcutControls";
import { windowKeyChange, windowShortcutGroups, type WindowShortcut } from "./shortcutRows";

/** A key press in the stored form (`Mod+Shift+K`); null while only modifiers are held. */
function bindingOfEvent(e: KeyLike): string | null {
  const chord = chordOfEvent(e);
  return chord ? formatBinding(chord) : null;
}

function WindowShortcutRow({ row, overrides, save }: { row: WindowShortcut; overrides: Keybindings; save: (overrides: Keybindings) => void }) {
  const { command } = row;
  const record = async (key: string | null) => {
    const change = windowKeyChange(row, key, overrides);
    if (!change) return;
    if (change.holder && key && !(await confirmReassign(chordLabel(key), command.title, change.holder))) return;
    save(change.next);
  };
  return (
    <Row label={command.title}>
      <div className="shortcut-control">
        <SlotButton shown={row.overridden} label={`Reset ${command.title}`} title="Reset to default" onClick={() => void record(row.defaultKey)}>
          <RotateCcw size="0.846rem" />
        </SlotButton>
        <SlotButton shown={row.key !== null} label={`Remove shortcut for ${command.title}`} title="Remove shortcut" onClick={() => void record(null)}>
          <X size="0.846rem" />
        </SlotButton>
        <ShortcutRecorder value={row.key} parse={bindingOfEvent} label={chordLabel} onChange={(key) => void record(key)} name={command.title} />
      </div>
    </Row>
  );
}

const matchesCommand = (c: PageCommand, needle: string) => !needle || c.title.toLowerCase().includes(needle) || c.id.toLowerCase().includes(needle);

/** The windows' own keys (`keybindings.json`), in page notation (`Mod+Shift+K`), grouped by where they work. */
function WindowShortcuts() {
  const overrides = useStore((s) => s.keybindings);
  const saveKeybindings = useStore((s) => s.saveKeybindings);
  const commands = usePageCommands();
  const save = (next: Keybindings) => void saveKeybindings(next);
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  const groups = windowShortcutGroups(commands.filter((c) => matchesCommand(c, needle)), overrides);
  return (
    <>
      <InsetField icon={<Search size="1.077rem" />} className="settings-search">
        <input aria-label="Search shortcuts" placeholder="Search commands" value={search} onChange={(e) => setSearch(e.target.value)} />
      </InsetField>
      {groups.length === 0 && (
        <Group>
          <div className="settings-row muted">No matching commands.</div>
        </Group>
      )}
      {groups.map((group) => (
        <Group key={group.title} title={group.title}>
          {group.rows.map((row) => (
            <WindowShortcutRow key={row.command.id} row={row} overrides={overrides} save={save} />
          ))}
        </Group>
      ))}
    </>
  );
}

export function ShortcutsPage({ s, set }: SettingsPageProps) {
  const overview = useApiResult("shortcuts", api.shortcutOverview).data;
  return (
    <>
      {overview && <GlobalShortcuts overview={overview} s={s} set={set} />}
      {overview && overview.menu.length > 0 && <MenuShortcuts menu={overview.menu} />}
      <WindowShortcuts />
    </>
  );
}
