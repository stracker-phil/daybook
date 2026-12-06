/** Pieces Settings → Shortcuts' window and global rows share. */
import type { ReactNode } from "react";
import { confirm } from "@burrow/ui";

/** Keeps its slot when hidden, so the recorder beside it never moves. */
export function SlotButton({ shown, label, title, onClick, children }: { shown: boolean; label: string; title: string; onClick: () => void; children: ReactNode }) {
  if (!shown) return <span className="icon-btn icon-btn--tiny slot-hidden" aria-hidden="true" />;
  return (
    <button type="button" className="icon-btn icon-btn--tiny" aria-label={label} title={title} onClick={onClick}>
      {children}
    </button>
  );
}

/** Asks whether `title` may take `key` from `holder`, which is left without a shortcut. */
export function confirmReassign(key: string, title: string, holder: string): Promise<boolean> {
  return confirm({
    title: `${key} is used by “${holder}”`,
    text: `Give it to “${title}” instead? “${holder}” is left without a shortcut.`,
    action: "Reassign",
    safe: true,
    defaultButton: "action",
    attributes: { "data-stage": "sheet:reassign", "data-stage-label": "Reassign the shortcut", "data-stage-role": "region" },
  });
}
