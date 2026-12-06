import { useRef, useState, type KeyboardEvent } from "react";

export interface PanelChoice<T> {
  id: T;
  label: string;
}

const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };

/**
 * Choices in a form row: one tab stop, ← → move within it, Space or a click picks. Several may be pressed; the
 * caller decides what a pick does.
 */
export function PanelChoices<T extends string | number>({ label, choices, chosen, onPick, disabled, wrap }: {
  label: string;
  choices: PanelChoice<T>[];
  chosen: T[];
  onPick: (id: T) => void;
  disabled?: boolean;
  /** Chips that wrap onto several lines. */
  wrap?: boolean;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const [moved, setMoved] = useState<number | null>(null);
  const firstChosen = choices.findIndex((choice) => chosen.includes(choice.id));
  const stop = Math.min(moved ?? Math.max(0, firstChosen), choices.length - 1);
  const onKeyDown = (e: KeyboardEvent) => {
    const step = STEPS[e.key];
    if (!step || e.metaKey || e.altKey || e.ctrlKey) return;
    e.preventDefault();
    const next = (stop + step + choices.length) % choices.length;
    setMoved(next);
    buttons.current[next]?.focus();
  };
  return (
    <div className={wrap ? "segmented panel-chips" : "segmented"} role="group" aria-label={label} onKeyDown={onKeyDown}>
      {choices.map((choice, index) => (
        <button
          key={choice.id}
          ref={(button) => {
            buttons.current[index] = button;
          }}
          type="button"
          className="segmented__btn"
          tabIndex={index === stop ? 0 : -1}
          disabled={disabled}
          aria-pressed={chosen.includes(choice.id)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setMoved(index);
            onPick(choice.id);
          }}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}
