/** Daybook's own parts of Settings pages; the shared blocks come from `@burrow/ui`. */
import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { SwitchInput, useDraft, type FieldCommit } from "@burrow/ui";

/** Rows that repeat per item or come from Rust as they are: the search finds their page, not each row. */
export function Unindexed({ children }: { children: ReactNode }) {
  return <div className="settings-unindexed">{children}</div>;
}

const rowClass = (...modifiers: (string | false | undefined)[]) => ["settings-row", ...modifiers].filter(Boolean).join(" ");

/** A file path with `/Users/name/…` shortened to `~/…`. */
export const tildePath = (path: string) => path.replace(/^\/Users\/[^/]+/, "~");

/** A file path, shortened by `tildePath`, selectable for copying. */
export function PathText({ path }: { path: string }) {
  return <span className="mono selectable">{tildePath(path)}</span>;
}

/** Controls without a label: one line of a repeating item, or a value right under the switch it depends on. */
export function ControlRow({ nested, stacked, className, children }: { nested?: boolean; stacked?: boolean; className?: string; children: ReactNode }) {
  return <div className={rowClass("control-row", nested && "settings-row--nested", stacked && "settings-row--stacked", className)}>{children}</div>;
}

export function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <div>
      <button type="button" className="btn" onClick={onClick}>
        {label}
      </button>
    </div>
  );
}

/** The last row of an item's card: what adds to it on the left, the item's own move and remove on the right. */
export function EntryFooter({ children }: { children: ReactNode }) {
  return <div className="settings-row entry-footer">{children}</div>;
}

/** The switch that gates the block below it, with an optional accessory at the end. */
export function LeadSwitch({ label, title, checked, onChange, accessory, children }: {
  label: string;
  /** Shown instead of `label`, e.g. with a field in it; `label` then names the switch. */
  title?: ReactNode;
  checked: boolean;
  onChange: (on: boolean) => void;
  accessory?: ReactNode;
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="lead-block">
      <div className="lead-switch">
        <SwitchInput id={id} aria-label={title ? label : undefined} checked={checked} onChange={onChange} />
        {title ? <div className="lead-title">{title}</div> : <label htmlFor={id}>{label}</label>}
        {accessory}
      </div>
      {children && <div className={checked ? "form-grid" : "form-grid off"}>{children}</div>}
    </div>
  );
}

/** A label and a control: one line of a LeadSwitch block. */
export function FormRow({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <>
      {htmlFor ? (
        <label className="form-grid-label" htmlFor={htmlFor}>
          {label}
        </label>
      ) : (
        <div className="form-grid-label">{label}</div>
      )}
      <div className="form-grid-control">
        {children}
        {hint && <span className="form-grid-hint">{hint}</span>}
      </div>
    </>
  );
}

/** A text field as one line of a LeadSwitch block. */
export function FormText({ label, value, placeholder, hint, onCommit }: { label: string; value: string; placeholder?: string; hint?: ReactNode; onCommit: FieldCommit<string> }) {
  const id = useId();
  return (
    <FormRow label={label} htmlFor={id} hint={hint}>
      <DraftInput id={id} className="input" placeholder={placeholder} value={value} onCommit={onCommit} />
    </FormRow>
  );
}

/** A switch with its text to the right, e.g. as the control of a `FormRow`. */
export function InlineSwitch({ label, text, checked, onChange }: { label: string; text: ReactNode; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="inline-switch">
      <SwitchInput aria-label={label} checked={checked} onChange={onChange} />
      <span className="o2">{text}</span>
    </label>
  );
}

/** A checkbox with its label to the right; `children` follow the label. */
export function Checkbox({ label, checked, disabled, onChange, children }: { label: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; children?: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
      {children}
    </label>
  );
}

type DraftInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "type" | "min" | "max" | "required" | "onChange" | "onBlur" | "onKeyDown"> & {
  value: string;
  onCommit: FieldCommit<string>;
  type?: "text" | "number" | "time";
  /** A number's range; the field checks it before committing. */
  min?: number;
  max?: number;
  /** An empty value isn't saved; the field shows the saved one again. */
  required?: boolean;
};

const isWhole = (text: string, min = -Infinity, max = Infinity) => {
  const number = Number(text);
  return text.trim() !== "" && Number.isInteger(number) && number >= min && number <= max;
};

/** The refusal for a number outside its range. */
const rangeMessage = (min?: number, max?: number) =>
  min !== undefined && max !== undefined ? `Enter a whole number from ${min} to ${max}.` : "Enter a whole number.";

/** A bare input on `useDraft` for a field inside a line of its own: a refused value stays with its message. */
export function DraftInput({ value, onCommit, type = "text", min, max, required, ...input }: DraftInputProps) {
  const number = type === "number";
  const errorId = useId();
  const draft = useDraft({
    value,
    onCommit,
    required: required || number,
    commitSteps: number,
    check: number ? (text) => (isWhole(text, min, max) ? null : rangeMessage(min, max)) : undefined,
  });
  return (
    <>
      <input
        {...input}
        type={type}
        min={min}
        max={max}
        aria-invalid={draft.error ? true : undefined}
        aria-describedby={draft.error ? errorId : undefined}
        value={draft.text}
        onChange={draft.onChange}
        onBlur={draft.onBlur}
        onKeyDown={draft.onKeyDown}
      />
      {draft.error && (
        <span id={errorId} className="settings-field__error" role="alert">
          {draft.error}
        </span>
      )}
    </>
  );
}
