import { useEffect, useRef, useState } from "react";

export type MotionToken = "--motion-fast" | "--motion-base" | "--motion-slow" | "--motion-highlight";

/** A motion token's duration in ms, as `styles/motion.css` sets it (0 under reduced motion, or without styles). */
export function motionMs(token: MotionToken): number {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  const ms = Number.parseFloat(value);
  if (!Number.isFinite(ms)) return 0;
  return value.endsWith("ms") ? ms : ms * 1000;
}

/** True while `--motion-highlight` plays after `value` changes, never on mount: the row washes in the accent
 *  once (`.flash`). */
export function useFlash(value: string): boolean {
  const previous = useRef(value);
  const [flashing, setFlashing] = useState(false);
  useEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    setFlashing(true);
    const timer = setTimeout(() => setFlashing(false), motionMs("--motion-highlight"));
    return () => clearTimeout(timer);
  }, [value]);
  return flashing;
}
