import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useFieldListKeys } from "@burrow/ui";
import { api, toAppError, type ContextItem, type ContextState } from "../../api";
import { CurrentMarker, ESCAPE_HINT, PanelFooter, PanelList, PanelOption, PanelPrompt } from "./parts";
import { useActiveScroll } from "./useActiveScroll";

const idOf = (context: ContextItem) => context.id;

/** A digit 1…9, alone or with ⌘ only; else 0. */
function digitOf(e: KeyboardEvent): number {
  if (e.ctrlKey || e.altKey || e.shiftKey) return 0;
  return /^Digit[1-9]$/.test(e.code) ? Number(e.code.slice(5)) : 0;
}

/** The contexts, numbered; ↑↓ and ↵ or 1…9 (also with ⌘) switch. Rust closes the overlay, also when the pick is current. */
export function ContextView() {
  const [state, setState] = useState<ContextState | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    api.contextState().then(
      (next) => {
        setState(next);
        setActiveId(next.current);
      },
      (e) => setError(toAppError(e).message),
    );
  }, []);

  useEffect(() => {
    if (state) list.current?.focus();
  }, [state]);

  const contexts = state?.contexts ?? [];
  const choose = (context: ContextItem | null | undefined) => {
    if (context) api.runCommand(`mode:${context.id}`).catch((e) => setError(toAppError(e).message));
  };

  const keys = useFieldListKeys({
    rows: contexts,
    idOf,
    active: activeId,
    onHighlight: (context) => setActiveId(context?.id ?? null),
    onEnter: choose,
  });
  const activeRef = useActiveScroll<HTMLLIElement>(keys.keyMoves);


  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (keys.onKeyDown(e)) return;
    const digit = digitOf(e);
    if (digit && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!e.repeat) choose(contexts[digit - 1]);
    }
  };

  return (
    <div className="panel-card context-view">
      <PanelPrompt>Switch context</PanelPrompt>
      <PanelList ref={list} aria-label="Contexts" tabIndex={0} onKeyDown={onKeyDown}>
        {contexts.map((context, i) => (
          <PanelOption key={context.id} ref={context.id === keys.active?.id ? activeRef : undefined} selected={context.id === keys.active?.id} keys={i < 9 ? `${i + 1}` : ""} narrowKeys onMouseMove={() => keys.highlight(context)} onClick={() => choose(context)}>
            <span className="grow-text">{context.title}</span>
            {context.id === state?.current && <CurrentMarker context={context.color} />}
          </PanelOption>
        ))}
      </PanelList>
      <PanelFooter hints={[{ keys: ["↑", "↓"], label: "Context" }, { keys: ["↵"], label: "Switch" }, ESCAPE_HINT]} error={error} />
    </div>
  );
}
