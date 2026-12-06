export type MotionToken = "--motion-fast" | "--motion-base" | "--motion-slow" | "--motion-highlight";

/** A motion token's duration in ms, as the stylesheets set it (Burrow's `motion.css`) (0 under reduced motion, or without styles). */
export function motionMs(token: MotionToken): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  const ms = Number.parseFloat(value);
  if (!Number.isFinite(ms)) return 0;
  return value.endsWith("ms") ? ms : ms * 1000;
}
