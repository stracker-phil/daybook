/** The row or group Settings was opened at: scrolled into view and washed in the accent once. */
import { createContext, useContext, useEffect, useRef } from "react";

/** A new object per request, so opening the same row again reveals it again. */
export interface RevealTarget {
  id: string;
  /** Revealed instead while the row isn't shown. */
  under?: string;
}

export const ScrollTarget = createContext<RevealTarget | undefined>(undefined);

interface RevealState {
  revealed: boolean;
  fallback?: HTMLElement;
}

/** Per request: whether its row was revealed, and the `under` element that waits in case it isn't shown. */
const reveals = new WeakMap<RevealTarget, RevealState>();

function scrollAndFlash(element: HTMLElement) {
  element.scrollIntoView?.({ block: "start" });
  element.classList.remove("flash");
  void element.offsetWidth; // restarts the wash
  element.classList.add("flash");
}

/** A ref for the element shown under `anchor`; it is revealed when Settings was opened at it. */
export function useScrollTarget<E extends HTMLElement>(anchor: string | undefined) {
  const target = useContext(ScrollTarget);
  const ref = useRef<E>(null);
  useEffect(() => {
    const element = ref.current;
    if (!anchor || !target || !element) return;
    const state = reveals.get(target) ?? { revealed: false };
    reveals.set(target, state);
    if (state.revealed) return;
    if (anchor === target.id) {
      state.revealed = true;
      state.fallback?.classList.remove("flash");
      scrollAndFlash(element);
    } else if (anchor === target.under && !state.fallback) {
      state.fallback = element;
      // After this render's effects: the row itself may be shown further down and take the wash.
      queueMicrotask(() => {
        if (!state.revealed) scrollAndFlash(element);
      });
    }
  }, [anchor, target]);
  return ref;
}
