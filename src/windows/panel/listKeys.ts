import { useCallback, useEffect, useRef, useState } from "react";

/** `index` moved by `step` in a list of `count`, wrapping at both ends. */
export const cycle = (index: number, step: number, count: number) => (index + step + count) % count;

/**
 * The highlighted row's ref, and `keyMoved` for a key that moves the highlight or changes the rows: the row then
 * highlighted scrolls into view. The pointer and clicks never call it, so they never scroll the list.
 */
export function useKeyScroll<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [moves, setMoves] = useState(0);
  useEffect(() => {
    // jsdom has no scrollIntoView.
    if (moves > 0) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [moves]);
  const keyMoved = useCallback(() => setMoves((count) => count + 1), []);
  return { ref, keyMoved };
}
