import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { motionMs } from "../lib/motion";
import { useStore, type Toast } from "../state/store";

const AUTO_DISMISS_MS = { success: 2500, info: 4000, error: 8000 };
/** A toast with an action (Undo) stays long enough to reach it. */
const ACTION_DISMISS_MS = 10_000;

/** Fades the toast out, then removes it. */
function useLeave(id: number) {
  const dismiss = useStore((s) => s.dismissToast);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const leave = useCallback(() => {
    setLeaving(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => dismiss(id), motionMs("--motion-base"));
  }, [dismiss, id]);
  return { leaving, leave };
}

function ToastItem({ toast }: { toast: Toast }) {
  const { leaving, leave } = useLeave(toast.id);
  useEffect(() => {
    const ttl = toast.action ? (toast.action.ttlMs ?? ACTION_DISMISS_MS) : AUTO_DISMISS_MS[toast.kind];
    const timer = setTimeout(leave, ttl);
    return () => clearTimeout(timer);
  }, [toast, leave]);
  const [details, setDetails] = useState(false);
  const Icon = toast.kind === "error" ? AlertTriangle : toast.kind === "success" ? CheckCircle2 : Info;
  const [headline, ...rest] = toast.kind === "error" ? errorLines(toast.message) : [toast.message];
  return (
    <div className={`toast toast--${toast.kind}`} data-leaving={leaving} role={toast.kind === "error" ? "alert" : "status"}>
      <Icon size="1.154rem" />
      <span className="toast__text">
        {toast.kind === "error" && <strong className="toast__title">Something went wrong{toast.count > 1 ? ` (×${toast.count})` : ""}</strong>}
        {toast.kind !== "error" && toast.count > 1 && <span className="muted">×{toast.count} </span>}
        <span>{headline}</span>
        {rest.length > 0 && (
          <>
            {" "}
            <button className="link-btn" onClick={() => setDetails((d) => !d)}>
              {details ? "Hide details" : "Details"}
            </button>
            {details && <pre className="toast__details scroller">{rest.join("\n")}</pre>}
          </>
        )}
      </span>
      {toast.action && (
        <button
          className="link-btn toast__action"
          onClick={() => {
            leave();
            toast.action?.run();
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button className="icon-btn icon-btn--tiny" aria-label="Dismiss" onClick={leave}>
        <X size="0.923rem" />
      </button>
    </div>
  );
}

/** First line is the headline; the raw remainder (stack, SQL, codes) hides behind "Details". */
function errorLines(message: string): string[] {
  const clean = message.replace(/^Unexpected error:\s*/, "").trim();
  const [first, ...rest] = clean.split(/\n+/);
  const headline = first.length > 160 ? `${first.slice(0, 157)}…` : first;
  const detail = [first.length > 160 ? first : null, ...rest].filter((l): l is string => !!l);
  return [headline, ...detail];
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} />
      ))}
    </div>
  );
}
