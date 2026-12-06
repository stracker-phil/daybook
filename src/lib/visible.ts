import { isDocumentVisible } from "@burrow/ui";

/** Calls `reload` each time the window shows again; returns the cleanup. */
export function onShown(reload: () => void): () => void {
  const whenShown = () => {
    if (isDocumentVisible()) reload();
  };
  document.addEventListener("visibilitychange", whenShown);
  return () => document.removeEventListener("visibilitychange", whenShown);
}
