import { useAppearance } from "@burrow/ui";
import type { RailTheme } from "../../api";

/** The rail and its tooltip have their own light or dark look (Settings → Rail → Look), apart from the app's schemes. */
export function useRailTheme(theme: RailTheme | undefined, accent: string | undefined) {
  useAppearance(theme ?? "system", accent);
}
