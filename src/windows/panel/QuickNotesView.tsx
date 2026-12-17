import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { NotebookPen, Plus } from "lucide-react";
import { api, toAppError, type QuickNoteTopics, type TopicRow } from "../../api";
import { useKeyScroll } from "./listKeys";
import { ESCAPE_HINT, fieldStage, PanelFooter, PanelInput, PanelList, PanelOption } from "./parts";

const STEPS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
/** How far each `#` past `###` indents a topic, in px. */
const INDENT = 14;

/** The quick-notes picker: today's topics and a new one for the typed title; ↵ opens it in the editor. */
export function QuickNotesView() {
  const [query, setQuery] = useState("");
  /** `query` is what `topics` answers; ↵ on an older answer waits for the current one. */
  const [data, setData] = useState<{ query: string; topics: QuickNoteTopics } | null>(null);
  const openWhenListed = useRef(false);
  const opening = useRef(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { ref: activeRef, keyMoved } = useKeyScroll<HTMLLIElement>();

  useEffect(() => {
    let current = true;
    api.quickNotesList(query).then(
      (next) => {
        if (!current) return;
        setData({ query, topics: next });
        setActive(0);
        keyMoved();
        if (openWhenListed.current) {
          openWhenListed.current = false;
          open(next.rows[0]);
        }
      },
      (e) => {
        if (current) setError(toAppError(e).message);
      },
    );
    return () => {
      current = false;
    };
  }, [query, keyMoved]);

  const topics = data?.topics;
  const rows = topics?.rows ?? [];
  /** One open at a time, so a create can't run twice. */
  function open(row: TopicRow | undefined) {
    if (!row || opening.current) return;
    opening.current = true;
    api
      .quickNotesOpen(row.topic, row.create)
      .catch((e) => setError(toAppError(e).message))
      .finally(() => {
        opening.current = false;
      });
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const step = STEPS[e.key];
    if (step && rows.length > 0) {
      e.preventDefault();
      setActive((i) => (i + step + rows.length) % rows.length);
      keyMoved();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (e.repeat) return;
      if (data?.query === query) open(rows[active]);
      else openWhenListed.current = true;
    }
  };

  return (
    <div className="panel-card palette-view">
      <PanelInput
        icon={<NotebookPen size={20} aria-hidden="true" />}
        attributes={fieldStage("Quick note topic")}
        aria-label="Topic"
        placeholder={`Pick a topic under ${topics?.notesHeading ?? "## Notes"} or type a new title…`}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <PanelList className="quick-topics" aria-label="Topics">
        {rows.map((row, index) => (
          <PanelOption
            key={`${row.create ? "new" : "old"}:${row.topic.level}:${row.topic.title}`}
            ref={index === active ? activeRef : undefined}
            selected={index === active}
            lead={row.create ? <Plus size={16} aria-hidden="true" /> : undefined}
            leadTone="secondary"
            onMouseMove={() => setActive(index)}
            onClick={() => open(row)}
          >
            {!row.create && (
              <span className="o3 quick-topic-level" style={{ paddingLeft: (row.topic.level - 3) * INDENT }}>
                {"#".repeat(row.topic.level)}
              </span>
            )}
            <span className="grow-text">{row.create ? `New topic “${row.topic.title}”` : row.topic.title}</span>
          </PanelOption>
        ))}
        {topics && !topics.hasTopics && rows.length === 0 && <li className="panel-empty">No topics today yet. Type a title to start one.</li>}
      </PanelList>
      <PanelFooter hints={[{ keys: ["↑", "↓"], label: "Topic" }, { keys: ["↵"], label: "Open" }, ESCAPE_HINT]} error={error} />
    </div>
  );
}
