import { useEffect, useRef } from "react";

/**
 * The highlighted row's ref. The row scrolls into view on a key move (`keyMoves` of `useFieldListKeys`) or when
 * `rows` changes (new matches), never for the pointer, which would pull the list out from under it.
 */
export function useActiveScroll<T extends HTMLElement>(keyMoves: number, rows?: unknown) {
  const ref = useRef<T>(null);
  useEffect(() => {
    // jsdom has no scrollIntoView.
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [keyMoves, rows]);
  return ref;
}
