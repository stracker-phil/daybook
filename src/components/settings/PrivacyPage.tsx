import { Group, InlineAlert, Row, Switch, useApiResult } from "@burrow/ui";
import { api, toAppError } from "../../api";
import type { SettingsPageProps, SettingsRow } from "../../registry/settingsPages";
import { runBusCommand } from "../../state/requests";
import { PathText, Unindexed } from "./controls";

export const PRIVACY_ROWS: SettingsRow[] = [
  { id: "privacy.mac", title: "On this Mac" },
  { id: "privacy.state", title: "Settings and state", keywords: ["config", "data folder", "files"] },
  { id: "privacy.vault", title: "Vault", keywords: ["obsidian", "notes"] },
  { id: "privacy.tokens", title: "Tokens", keywords: ["keychain", "slack", "secret", "password"] },
  { id: "privacy.sent", title: "Sent elsewhere", keywords: ["network", "hosts", "telemetry"] },
  { id: "privacy.apps", title: "Other apps", keywords: ["timetracker", "taskboard", "launcher"] },
  { id: "privacy.action-log", title: "Action log", keywords: ["actions.log", "sent", "history"] },
  { id: "privacy.usage", title: "Record usage", keywords: ["statistics", "analytics"] },
  { id: "privacy.usage-log", title: "Usage log", keywords: ["usage-*.jsonl", "show usage log"] },
];

const openLogFolder = () => runBusCommand("app:logs", "Couldn't open the log folder");
const showUsageLog = () => runBusCommand("app:usageLog", "Couldn't show the usage log");

/** Settings → Privacy & Data: what Daybook keeps on this Mac and what it sends elsewhere. */
export function PrivacyPage({ s, set }: SettingsPageProps) {
  const about = useApiResult("about", api.aboutInfo, { toError: toAppError });
  if (about.error) return <InlineAlert title="Couldn't read what Daybook keeps." action={{ label: "Try Again", run: about.reload }}>{about.error.message}</InlineAlert>;
  if (!about.data) return null;
  const { configDir, keychainService, keychainAccounts, hosts } = about.data;
  return (
    <>
      <Group title="On this Mac" anchor="privacy.mac">
        <Row label="Settings and state" anchor="privacy.state" description={<PathText path={configDir} />} />
        <Row label="Vault" anchor="privacy.vault" description={s.vault.path ? <PathText path={s.vault.path} /> : "None chosen yet."}>
          <span className="o2">Read and written</span>
        </Row>
        <Row label="Tokens" anchor="privacy.tokens" description={`Login Keychain, service ${keychainService}: ${keychainAccounts.join(", ")}.`} />
      </Group>
      <Group title="Sent elsewhere" anchor="privacy.sent">
        <Unindexed>
          {hosts.map(({ host, sends }) => (
            <Row key={host} label={host} description={sends} />
          ))}
        </Unindexed>
        <Row label="Other apps" anchor="privacy.apps" description="TimeTracker, Taskboard and Project Launcher, through their command-line tools. Links open in your browser." />
        <Row label="Action log" anchor="privacy.action-log" description="Everything Daybook sent to Obsidian, Slack and TimeTracker, and what triggered it, in Actions.log.">
          <button type="button" className="btn" onClick={openLogFolder}>
            Open Log Folder
          </button>
        </Row>
        <Switch
          anchor="privacy.usage"
          label="Record usage"
          description="Which commands, windows and overlays you use and how, kept on this Mac for a year. Never what you type, your notes or names."
          checked={s.recordUsage}
          onChange={(recordUsage) => set({ recordUsage })}
        />
        <Row label="Usage log" anchor="privacy.usage-log" description="One file per month in the usage folder.">
          <button type="button" className="btn" onClick={showUsageLog}>
            Show Usage Log
          </button>
        </Row>
      </Group>
    </>
  );
}
