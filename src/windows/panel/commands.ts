import { handlePageKeydown, registerPageCommands } from "@burrow/ui";
import { api } from "../../api";

/** The overlay's own keys, the window's only commands; returns the function that takes them out again. */
export function installPanelCommands(): () => void {
  return registerPageCommands([{ id: "panel.close", title: "Close overlay", defaultBinding: "Escape", run: () => void api.panelClose() }]);
}

/**
 * The overlay's keydown handler, in the bubble phase so the views answer first: a view that handles a key
 * itself (Escape back to a list, ↵ to run) calls `preventDefault()`. Burrow's rules decide the rest.
 */
export function handlePanelKeydown(e: KeyboardEvent) {
  if (!e.defaultPrevented) handlePageKeydown(e);
}
