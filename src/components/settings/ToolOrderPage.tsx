import { Group, Row, SwitchInput } from "@burrow/ui";
import type { ToolPlacement } from "../../api";
import type { SettingsPageProps } from "../../registry/settingsPages";
import { Unindexed } from "./controls";
import { ItemActions, moveItem, replaceItem } from "./fields";
import { TOOL_INFO } from "./toolInfo";

function PlaceSwitch({ label, checked, readOnly, onChange }: { label: string; checked: boolean; readOnly?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="check">
      <SwitchInput checked={checked} readOnly={readOnly} onChange={onChange} />
      {label}
    </label>
  );
}

/** Settings → Tool Order. */
export function ToolOrderPage({ s, set }: SettingsPageProps) {
  const tools = s.tools;
  const save = (next: ToolPlacement[]) => set({ tools: next });
  return (
    <Group>
      <Unindexed>
      {tools.map((tool, i) => {
        const info = TOOL_INFO[tool.id];
        const Icon = info.icon;
        return (
          <Row key={tool.id} label={info.label} icon={<Icon size="1.077rem" aria-hidden="true" />} description={info.description}>
            <PlaceSwitch label="Rail" checked={tool.rail} onChange={(rail) => save(replaceItem(tools, i, { rail }))} />
            <PlaceSwitch label="Window" checked={tool.window} readOnly={tool.id === "hub"} onChange={(window) => save(replaceItem(tools, i, { window }))} />
            <ItemActions index={i} count={tools.length} onMove={(from, to) => save(moveItem(tools, from, to))} />
          </Row>
        );
      })}
      </Unindexed>
    </Group>
  );
}
