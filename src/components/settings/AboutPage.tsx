import { AboutPage as BurrowAboutPage, DataFolderRow, InlineAlert, LogFolderRow, settingsIndexRows, useApiResult } from "@burrow/ui";
import { api, toAppError } from "../../api";
import type { SettingsRow } from "../../registry/settingsPages";
import { runBusCommand } from "../../state/requests";
import { PathText, tildePath } from "./controls";

export const ABOUT_ROWS: SettingsRow[] = settingsIndexRows().about;

/** Settings → About on Burrow's page: the name, the version and the folders Daybook writes to. */
export function AboutPage() {
  const about = useApiResult("about", api.aboutInfo, { toError: toAppError });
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
