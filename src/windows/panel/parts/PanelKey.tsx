import type { ReactNode } from "react";

/** One key as an outline cap, in a button's label or a footer prefix. */
export function PanelKey({ children }: { children: ReactNode }) {
  return <kbd className="panel-key">{children}</kbd>;
}
