import type { ReactNode } from "react";

/** A labelled line of the link form. */
export function FormRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="link-form-row">
      <span className="link-form-label" aria-hidden="true">
        {label}
      </span>
      <div className="link-form-controls">{children}</div>
    </div>
  );
}
