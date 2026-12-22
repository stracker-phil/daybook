/** OKLCH lightness of shade 0 and the step between shades (TimeTracker's `shadeLightness`). */
const DARKEST = 0.36;
const SHADE_STEP = 0.06;

/** A TimeTracker project's colour as CSS: an accent hue at one of its shades (0 darkest). */
export const accentColor = (accent: string, shade: number) => `oklch(from var(--accent-hue-${accent}, var(--text-muted)) ${(DARKEST + shade * SHADE_STEP).toFixed(2)} c h)`;
