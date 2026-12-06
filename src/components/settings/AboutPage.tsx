import { AboutPage as BurrowAboutPage, DataFolderRow, InlineAlert, LogFolderRow } from "@burrow/ui";
import { api } from "../../api";
import { useApiResult } from "../../lib/useApiResult";
import type { SettingsRow } from "../../registry/settingsPages";
import { runBusCommand } from "../../state/requests";
import { PathText, tildePath } from "./controls";

/** Burrow's anchors for the version, data and log rows. */
export const ABOUT_ROWS: SettingsRow[] = [
  { id: "about-version", title: "Version", keywords: ["release", "build"] },
  { id: "about-data", title: "Data", keywords: ["data folder", "settings", "config", "files"] },
  { id: "about-logs", title: "Logs", keywords: ["log folder", "bug report"] },
];

/** Settings → About on Burrow's page: the name, the version and the folders Daybook writes to. */
export function AboutPage() {
  const about = useApiResult("about", api.aboutInfo);
  if (about.error) return <InlineAlert title="Couldn't read About." action={{ label: "Try Again", run: about.reload }}>{about.error.message}</InlineAlert>;
  if (!about.data) return null;
  const { name, version, configDir, logDir } = about.data;
  return (
    <BurrowAboutPage name={name} version={version}>
      <DataFolderRow description={<PathText path={configDir} />} onShow={() => runBusCommand("app:data", "Couldn't show the data folder")} />
      <LogFolderRow appName={name} texts={{ logsDescription: () => tildePath(logDir) }} onOpen={() => runBusCommand("app:logs", "Couldn't open the log folder")} />
    </BurrowAboutPage>
  );
}
