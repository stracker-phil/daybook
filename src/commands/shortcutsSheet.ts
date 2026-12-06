/** Whether the `?` sheet shows; `ShortcutsHost` draws it. */
import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const shortcutsOpen = (): boolean => open;

export function setShortcutsOpen(next: boolean) {
  if (open === next) return;
  open = next;
  for (const listener of listeners) listener();
}

export const useShortcutsOpen = (): boolean => useSyncExternalStore(subscribe, shortcutsOpen);
