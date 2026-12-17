import type { DataAttributes, PanelHint } from "@burrow/ui";

export { PanelCaption, PanelFooter, PanelHintItem, PanelInput, PanelList, PanelOption, PanelPrompt, type PanelHint } from "@burrow/ui";
export { CurrentMarker } from "./CurrentMarker";
export { PanelKey } from "./PanelKey";
export { MAX_PROJECT_KEYS, ProjectKeys } from "./ProjectKeys";
export { PanelSegmented, type PanelSegment } from "./PanelSegmented";
export { PanelChoices, type PanelChoice } from "./PanelChoices";

export const ESCAPE_HINT: PanelHint = { keys: ["esc"], label: "Cancel" };
export const CLOSE_HINT: PanelHint = { keys: ["esc"], label: "Close" };

/** A `PanelList`'s highlight in the current context's tint; grey without a context. */
export const CONTEXT_HIGHLIGHT = "var(--context-tint, var(--list-selection))";

/** A `PanelInput` row's anchor for Stage: `panel:input` unless the view names its own. */
export function fieldStage(label: string | undefined, stage = "panel:input"): DataAttributes {
  return { "data-stage": stage, ...(label !== undefined && { "data-stage-label": label }), "data-stage-role": "field" };
}
