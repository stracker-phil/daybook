import { Group, TextField } from "@burrow/ui";
import type { Jira } from "../../api";
import type { SettingsPageProps } from "../../registry/settingsPages";

const DEFAULT_PREFIX = "QRS";

/** Where issue 6805 would open in the browser; null without a URL. */
function exampleUrl({ baseUrl, defaultPrefix }: Jira): string | null {
  if (!baseUrl) return null;
  return `${baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`}${defaultPrefix || DEFAULT_PREFIX}-6805`;
}

/** Connections → Jira. Rust checks both fields on save; a refused value stays in its field with Rust's message
 *  under it. */
export function JiraGroup({ s, commit }: SettingsPageProps) {
  const jira = s.jira;
  const example = exampleUrl(jira);
  const fallbackHint = example ? `Issue 6805 then opens ${example}` : "The part of an issue link before the key.";
  return (
    <Group title="Jira" anchor="jira" description="Open Jira Issue opens an issue by number, key or link in Taskboard.">
      <TextField anchor="jira.browser-fallback-url"
        label="Browser fallback URL"
        description={`Used when Taskboard is missing or can't show the issue. ${fallbackHint}`}
        placeholder="https://example.atlassian.net/browse/"
        wide
        value={jira.baseUrl}
        onCommit={(baseUrl) => commit({ jira: { ...jira, baseUrl: baseUrl.trim() } })}
      />
      <TextField anchor="jira.default-project"
        label="Default project"
        description="Used when you type only a number."
        placeholder={DEFAULT_PREFIX}
        value={jira.defaultPrefix}
        onCommit={(defaultPrefix) => commit({ jira: { ...jira, defaultPrefix: defaultPrefix.trim() } })}
      />
    </Group>
  );
}
