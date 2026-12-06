import { Group, Row, TextField } from "@burrow/ui";
import { api } from "../../api";
import { useApiResult } from "../../lib/useApiResult";
import type { SettingsPageProps } from "../../registry/settingsPages";
import { fail } from "../../state/requests";
import { PathText } from "./controls";

const dailyNotePattern = ({ folder, format }: { folder: string; format: string }) => (folder ? `${folder}/${format}` : format);

function State({ found, yes, no }: { found: boolean; yes: string; no: string }) {
  return <span className={`settings-state ${found ? "found" : "missing"}`}>{found ? yes : no}</span>;
}

/** Connections → Vault and Obsidian CLI. */
export function VaultGroups({ s, set }: SettingsPageProps) {
  const vault = s.vault;
  const vaultInfoKey = JSON.stringify([vault.path, vault.obsidianCliPath, s.dailyNote]);
  const info = useApiResult(vaultInfoKey, api.vaultInfo, { keepData: true }).data;

  const choose = async () => {
    try {
      const path = await api.chooseFolder();
      if (path) set({ vault: { ...vault, path } });
    } catch (e) {
      fail(e, "Could not choose the vault");
    }
  };

  const dailyNotes = info?.dailyNotes;
  const cliPath = info?.obsidianCli;
  const cliDescription = cliPath ? <PathText path={cliPath} /> : info ? "Not found." : undefined;
  return (
    <>
      <Group title="Vault" anchor="vault">
        <Row anchor="vault.vault-folder" label="Vault folder" description={vault.path ? <PathText path={vault.path} /> : "Choose the folder of your Obsidian vault."}>
          <button type="button" className={vault.path ? "btn" : "btn btn--primary"} onClick={() => void choose()}>
            {vault.path ? "Change…" : "Choose…"}
          </button>
        </Row>
        {vault.path && (
          <>
            <TextField anchor="vault.vault-name"
              label="Vault name"
              description="As Obsidian shows it; used for obsidian:// links and the Obsidian CLI."
              required
              value={vault.name}
              onCommit={(name) => set({ vault: { ...vault, name: name.trim() } })}
            />
            {dailyNotes && (
              <Row anchor="vault.daily-notes"
                label="Daily notes"
                description={dailyNotes.fromObsidian ? "From Obsidian's Daily notes settings." : "Fallback (Settings → Daily Note), because .obsidian/daily-notes.json wasn't found."}
              >
                <span className="mono selectable">{dailyNotePattern(dailyNotes)}</span>
              </Row>
            )}
            {info && (
              <Row anchor="vault.today-s-note" label="Today's note" description={info.todayNote ? <PathText path={info.todayNote} /> : undefined}>
                <State found={info.todayNoteExists} yes="Found" no="Not created yet" />
              </Row>
            )}
          </>
        )}
      </Group>
      <Group anchor="vault.obsidian-cli" title="Obsidian CLI" description="Creates today's note when it's missing, so your template runs. Turn it on in Obsidian → Settings → General → Command line interface.">
        <Row anchor="vault.status" label="Status" description={cliDescription}>
          {info && <State found={!!info.obsidianCli} yes="Found" no="Missing" />}
        </Row>
        <TextField anchor="vault.custom-path"
          label="Custom path"
          description="Leave empty to find it automatically."
          placeholder="/usr/local/bin/obsidian"
          value={vault.obsidianCliPath}
          onCommit={(obsidianCliPath) => set({ vault: { ...vault, obsidianCliPath: obsidianCliPath.trim() } })}
        />
      </Group>
    </>
  );
}
