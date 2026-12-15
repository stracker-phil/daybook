import { setUsageRecorder } from "@burrow/ui";
import { api } from "../api";

/** Hands the page's usage events to Rust; once per window, before the first render. */
export function installUsage() {
  setUsageRecorder(api.usageRecord);
}
