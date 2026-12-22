import { useLayoutEffect } from "react";
import { followAppearance } from "@burrow/ui";
import type { RailTheme } from "../../api";

/** The rail and its tooltip have their own light or dark look (Settings → Rail → Look), apart from the app's
 *  schemes. Not `useAppearance`: that remembers the look for the next window's first paint, which is the app's. */
export function useRailTheme(theme: RailTheme | undefined, accent: string | undefined) {
  useLayoutEffect(() => followAppearance(theme ?? "system", accent), [theme, accent]);
}
