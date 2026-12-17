import { useApiResult } from "@burrow/ui";
import { useState, type KeyboardEvent } from "react";
import { FileText } from "lucide-react";
import { api, type SearchResult } from "../../../api";
import { cycle } from "../listKeys";
import { PanelList, PanelOption } from "../parts";

const MAX_NOTES = 5;
const DELAY_MS = 120;
const STEPS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

/** The vault's notes that match `text`, none for `null`; ↑ ↓ highlight one and ↵ picks it. */
export function useNoteSuggestions(text: string | null, onPick: (path: string) => void) {
  const [active, setActive] = useState<string | null>(null);
  const search = useApiResult(text || null, () => api.searchQuery(text ?? "", []), { delayMs: DELAY_MS, keepData: true });
  const notes: SearchResult[] = text ? (search.data?.results ?? []).slice(0, MAX_NOTES) : [];
  const index = notes.findIndex((note) => note.path === active);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.metaKey || e.altKey || e.ctrlKey || notes.length === 0) return;
    const step = STEPS[e.key];
    if (step) {
      e.preventDefault();
      const next = index < 0 && step < 0 ? notes.length - 1 : cycle(index, step, notes.length);
      setActive(notes[next].path);
    } else if (e.key === "Enter" && index >= 0) {
      e.preventDefault();
      onPick(notes[index].path);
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
