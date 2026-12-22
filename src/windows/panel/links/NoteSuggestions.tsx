import { useApiResult, useFieldListKeys } from "@burrow/ui";
import type { KeyboardEvent } from "react";
import { FileText } from "lucide-react";
import { api, type SearchResult } from "../../../api";
import { PanelList, PanelOption } from "../parts";

const MAX_NOTES = 5;
const DELAY_MS = 120;
const pathOf = (note: SearchResult) => note.path;

/** The vault's notes that match `text`, none for `null`; ↑ ↓ highlight one and ↵ picks it. */
export function useNoteSuggestions(text: string | null, onPick: (path: string) => void) {
  const search = useApiResult(text || null, () => api.searchQuery(text ?? "", []), { delayMs: DELAY_MS, keepData: true });
  const notes: SearchResult[] = text ? (search.data?.results ?? []).slice(0, MAX_NOTES) : [];
  // No highlight before the first note, so ↵ still saves the form until one is picked.
  const { active, onKeyDown: listKeys } = useFieldListKeys({ rows: notes, idOf: pathOf, allowNone: true });
  const index = active ? notes.indexOf(active) : -1;
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (notes.length === 0) return;
    // Home and End stay with the caret of the URL field.
    if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "PageUp" || e.key === "PageDown") listKeys(e);
    else if (e.key === "Enter" && active && !e.defaultPrevented && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!e.repeat) onPick(active.path);
    }
  };
  return { notes, index, onKeyDown };
}

export function NoteSuggestions({ notes, index, onPick }: { notes: SearchResult[]; index: number; onPick: (path: string) => void }) {
  return (
    <PanelList className="link-notes" aria-label="Matching notes">
      {notes.map((note, i) => (
        <PanelOption key={note.path} selected={i === index} lead={<FileText size={16} aria-hidden="true" />} onClick={() => onPick(note.path)}>
          <span className="grow-text">{note.name}</span>
          <span className="palette-detail o3">{note.folder}</span>
        </PanelOption>
      ))}
    </PanelList>
  );
}
