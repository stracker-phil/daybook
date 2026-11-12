import { api } from "../../api";
import { useApiResult } from "../../lib/useApiResult";
import type { SettingsPageProps, SettingsRow } from "../../registry/settingsPages";
import { Group, PathText, Row, Unindexed } from "./controls";

export const PRIVACY_ROWS: SettingsRow[] = [
  { id: "privacy.mac", title: "On this Mac" },
  { id: "privacy.state", title: "Settings and state", keywords: ["config", "data folder", "files"] },
  { id: "privacy.vault", title: "Vault", keywords: ["obsidian", "notes"] },
  { id: "privacy.tokens", title: "Tokens", keywords: ["keychain", "slack", "secret", "password"] },
  { id: "privacy.sent", title: "Sent elsewhere", keywords: ["network", "hosts", "telemetry"] },
  { id: "privacy.apps", title: "Other apps", keywords: ["timetracker", "taskboard", "launcher"] },
];

/** What each host Daybook talks to receives (`docs/scopes.md`). */
const HOST_USES: Record<string, string> = {
  "slack.com": "Your Slack status, presence and the messages you confirm, with your token.",
  "itunes.apple.com": "The artist names you search for music entries, without a token.",
};

/** Settings → Privacy & Data: what Daybook keeps on this Mac and what it sends elsewhere. */
export function PrivacyPage({ s }: SettingsPageProps) {
  const about = useApiResult("about", api.aboutInfo);
  if (about.error) return <p className="settings-alert" role="alert">{about.error.message}</p>;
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
          {hosts.map((host) => (
            <Row key={host} label={host} description={HOST_USES[host]} />
          ))}
        </Unindexed>
        <Row label="Other apps" anchor="privacy.apps" description="TimeTracker, Taskboard and Project Launcher, through their command-line tools. Links open in your browser." />
      </Group>
    </>
  );
}
