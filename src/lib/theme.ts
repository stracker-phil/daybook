import { applyAppearance, applyRememberedAppearance, applyTextSize, rememberedAppearance, type Look, type SchemePerMode } from "@burrow/ui";
import { DEFAULT_TEXT_SIZE, SYSTEM_ACCENT, TEXT_SIZES, type Settings, type TextSize } from "../api/types";

type AppearanceSettings = Pick<Settings, "lightScheme" | "darkScheme" | "accent" | "textSize">;

/** Default (a dark sidebar beside light content) in light mode, Dark in dark mode, while no window has
 *  remembered a look. */
const DEFAULT_SCHEMES: SchemePerMode = { light: "default", dark: "dark" };

/** The scheme for each macOS mode, by the names the palettes key on (`data-scheme`). */
export const schemesOf = ({ lightScheme, darkScheme }: Pick<Settings, "lightScheme" | "darkScheme">): SchemePerMode => ({
  light: lightScheme,
  dark: darkScheme,
});

function textSizeOf(textSize: TextSize) {
  const sizeOf = (size: string) => TEXT_SIZES.find((t) => t.size === size);
  return sizeOf(textSize) ?? sizeOf(DEFAULT_TEXT_SIZE)!;
}

/** The settings as Burrow's `Look`; while they load, the remembered look stays. */
export function lookOf(settings: AppearanceSettings | null | undefined): Look {
  if (!settings) return { scheme: rememberedAppearance() ? undefined : DEFAULT_SCHEMES };
  return { scheme: schemesOf(settings), accent: settings.accent, textSize: textSizeOf(settings.textSize) };
}

/** Applies the settings to <html> once, for a window that does not follow later changes. */
export function applySettingsLook(settings: AppearanceSettings) {
  applyAppearance(schemesOf(settings), settings.accent);
  applyTextSize(textSizeOf(settings.textSize));
}

/** A window's first paint, before its settings load. */
export const applyEntryLook = () => applyRememberedAppearance(DEFAULT_SCHEMES, SYSTEM_ACCENT);
