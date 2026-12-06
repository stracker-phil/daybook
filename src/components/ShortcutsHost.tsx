import { useEffect } from "react";
import { ShortcutsDialog } from "@burrow/ui";
import { EVERY_WINDOW, setShortcutsOpen, useShortcutsOpen } from "../commands";

const STAGE = { "data-stage": "sheet:shortcuts", "data-stage-label": "Keyboard shortcuts", "data-stage-role": "region" } as const;
const TEXTS = { window: EVERY_WINDOW };
const close = () => setShortcutsOpen(false);

/** Burrow's `?` sheet while `shortcuts.show` has it open; unmounting closes it. */
export function ShortcutsHost() {
  const open = useShortcutsOpen();
  useEffect(() => close, []);
  return open ? <ShortcutsDialog onClose={close} attributes={STAGE} texts={TEXTS} /> : null;
}
