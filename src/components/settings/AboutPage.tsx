import { InlineAlert } from "@burrow/ui";
import { api } from "../../api";
import { useApiResult } from "../../lib/useApiResult";
import type { SettingsRow } from "../../registry/settingsPages";
import { runBusCommand } from "../../state/requests";
import { Group, PathText, Row } from "./controls";

export const ABOUT_ROWS: SettingsRow[] = [
  { id: "about.version", title: "Version" },
  { id: "about.data", title: "Data folder", keywords: ["settings", "config", "files"] },
  { id: "about.logs", title: "Logs", keywords: ["log folder"] },
];

/** Settings → About: the version and the folders Daybook writes to. */
export function AboutPage() {
  const about = useApiResult("about", api.aboutInfo);
  if (about.error) return <InlineAlert title="Couldn't read About." action={{ label: "Try Again", run: about.reload }}>{about.error.message}</InlineAlert>;
  if (!about.data) return null;
  const { name, version, configDir, logDir } = about.data;
  return (
    <Group>
      <Row label="Version" anchor="about.version">
        <span className="selectable">
          {name} {version}
        </span>
      </Row>
      <Row label="Data folder" anchor="about.data" description={<PathText path={configDir} />}>
        <button type="button" className="btn" onClick={() => runBusCommand("app:data", "Couldn't show the data folder")}>
          Show in Finder
        </button>
      </Row>
      <Row label="Logs" anchor="about.logs" description={<PathText path={logDir} />}>
        <button type="button" className="btn" onClick={() => runBusCommand("app:logs", "Couldn't open the log folder")}>
          Open Log Folder
        </button>
      </Row>
    </Group>
  );
}
