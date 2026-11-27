/** Whether the window shows; a hidden one skips its regular reloads and catches up when it shows again. */
export const isVisible = () => document.visibilityState === "visible";

/** Calls `reload` whenever the window shows again; returns the cleanup. */
export function onShown(reload: () => void): () => void {
  const whenShown = () => {
    if (isVisible()) reload();
  };
  document.addEventListener("visibilitychange", whenShown);
  return () => document.removeEventListener("visibilitychange", whenShown);
}
