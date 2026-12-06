import { useLayoutEffect } from "react";
import { applyAppearance, applyTextSize, useAppearance, type SchemePerMode } from "@burrow/ui";
import { DEFAULT_TEXT_SIZE, SYSTEM_ACCENT, TEXT_SIZES, type Settings, type TextSize } from "../api/types";

type AppearanceSettings = Pick<Settings, "lightScheme" | "darkScheme" | "accent" | "textSize">;

/** Default (a dark sidebar beside light content) in light mode, Dark in dark mode, until the settings load. */
const DEFAULT_SCHEMES: SchemePerMode = { light: "default", dark: "dark" };

/** The scheme for each macOS mode, by the names the palettes key on (`data-scheme`). */
export const schemesOf = ({ lightScheme, darkScheme }: Pick<Settings, "lightScheme" | "darkScheme">): SchemePerMode => ({
  light: lightScheme,
  dark: darkScheme,
});

function applyTextSizeSetting(textSize: TextSize) {
  const sizeOf = (size: string) => TEXT_SIZES.find((t) => t.size === size);
  applyTextSize(sizeOf(textSize) ?? sizeOf(DEFAULT_TEXT_SIZE)!);
}

/** Applies the settings to <html> once, for a window that does not follow later changes. */
export function applySettingsLook(settings: AppearanceSettings) {
  applyAppearance(schemesOf(settings), settings.accent);
  applyTextSizeSetting(settings.textSize);
}

/** Keeps <html> in step with the appearance settings and the macOS mode; the default look until they load. */
export function useSettingsLook(settings: AppearanceSettings | null | undefined) {
  const schemes = settings ? schemesOf(settings) : DEFAULT_SCHEMES;
  useAppearance(schemes, settings?.accent ?? SYSTEM_ACCENT);
  const textSize = settings?.textSize;
  useLayoutEffect(() => {
    if (textSize) applyTextSizeSetting(textSize);
  }, [textSize]);
}

/** Applies the default look for the macOS mode before settings load, so the first paint has colors. */
export function applyInitialLook() {
  applyAppearance(DEFAULT_SCHEMES, SYSTEM_ACCENT);
}
