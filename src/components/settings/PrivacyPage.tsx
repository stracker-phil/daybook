import { Group, InlineAlert, Row } from "@burrow/ui";
import { api } from "../../api";
import { useApiResult } from "../../lib/useApiResult";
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
];

const openLogFolder = () => runBusCommand("app:logs", "Couldn't open the log folder");

/** Settings → Privacy & Data: what Daybook keeps on this Mac and what it sends elsewhere. */
export function PrivacyPage({ s }: SettingsPageProps) {
  const about = useApiResult("about", api.aboutInfo);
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
      </Group>
    </>
  );
}
