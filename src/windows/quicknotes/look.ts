import type { TagStyle } from "@codemirror/language";
import { tags } from "@lezer/highlight";

/** The syntax stays visible and dimmed; headings, emphasis, code, quotes and links take Daybook's colors. */
export const HIGHLIGHT: readonly TagStyle[] = [
  { tag: tags.heading, color: "var(--heading-text)", fontWeight: "700" },
  { tag: tags.strong, color: "var(--style-purple)", fontWeight: "700" },
  { tag: tags.emphasis, color: "var(--accent-hue-teal)", fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: tags.monospace, backgroundColor: "var(--fill-hover)", borderRadius: "3px" },
  { tag: tags.quote, color: "var(--text-secondary)" },
  { tag: [tags.link, tags.url], color: "var(--accent)" },
  { tag: tags.processingInstruction, opacity: "0.5" },
];
