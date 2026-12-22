import { rankIndex, useApiResult, useFieldListKeys } from "@burrow/ui";
import { useMemo, useState } from "react";
import { History, Ticket } from "lucide-react";
import { api, toAppError } from "../../api";
import { CONTEXT_HIGHLIGHT, ESCAPE_HINT, fieldStage, PanelCaption, PanelFooter, PanelInput, PanelList, PanelOption, PanelPrompt, type PanelHint } from "./parts";
import { useActiveScroll } from "./useActiveScroll";

const MAX_SUGGESTIONS = 8;
const keyOf = (key: string) => key;
const textOf = (key: string): [string, string] => [key, ""];
const HINTS: PanelHint[] = [{ keys: ["↑", "↓"], label: "Suggestions" }, { keys: ["↵"], label: "Open" }, ESCAPE_HINT];

/**
 * Opens a Jira issue by number, key or link. Like an address bar: ↑↓ put a recent key into the field, none being
 * your own text; ↵ opens what the field shows. Rust closes the overlay once the issue opens.
 */
export function JiraView() {
  const suggestions = useApiResult("jira", api.jiraSuggestions).data;
  const [typed, setTyped] = useState("");
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const index = useMemo(() => rankIndex(suggestions ?? [], textOf), [suggestions]);
  const visible = useMemo(() => index.ranked(typed).slice(0, MAX_SUGGESTIONS), [index, typed]);

  const open = (input: string) => {
    if (input.trim()) api.jiraOpen(input).catch((e) => setError(toAppError(e).message));
  };

  const keys = useFieldListKeys({
    rows: visible,
    idOf: keyOf,
    allowNone: true,
    active: highlighted,
    onHighlight: setHighlighted,
    onEnter: (key) => open(key ?? typed),
  });
  const activeRef = useActiveScroll<HTMLLIElement>(keys.keyMoves);
  const current = keys.active;
  const value = current ?? typed;


  return (
    <div className="panel-card">
      <PanelPrompt>Open Jira issue</PanelPrompt>
      <PanelInput
        icon={<Ticket size={20} aria-hidden="true" />}
        attributes={fieldStage("Open Jira issue")}
        aria-label="Open Jira issue"
        placeholder="6805, QRS-6805 or a Jira link"
        value={value}
        onChange={(e) => {
          setTyped(e.target.value);
          setHighlighted(null);
          setError(null);
        }}
        onKeyDown={keys.onKeyDown}
      />
      {suggestions && suggestions.length > 0 && (
        <PanelList highlight={CONTEXT_HIGHLIGHT} className="jira-suggestions" aria-label="Last 7 days">
          {visible.length === 0 ? (
            <li role="presentation" className="panel-empty">
              Press ↵ to open it.
            </li>
          ) : (
            <PanelCaption>Last 7 Days</PanelCaption>
          )}
          {visible.map((key) => (
            <PanelOption key={key} ref={key === current ? activeRef : undefined} selected={key === current} lead={<History size={16} aria-hidden="true" />} onClick={() => open(key)}>
              <span className="grow-text">{key}</span>
            </PanelOption>
          ))}
        </PanelList>
      )}
      <PanelFooter hints={HINTS} error={error} />
    </div>
  );
}
