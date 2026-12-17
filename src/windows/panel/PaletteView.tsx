import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { KeyCaps } from "@burrow/ui";
import { Check, Command, FolderOpen, Layers, Link2, Music, type LucideIcon } from "lucide-react";
import { api, toAppError, type PaletteEntry, type PaletteKind, type PalettePrefix, type PaletteResults } from "../../api";
import { useKeyScroll } from "./listKeys";
import { CONTEXT_HIGHLIGHT, fieldStage, PanelCaption, PanelFooter, PanelInput, PanelKey, PanelList, PanelOption } from "./parts";

const ICONS: Record<PaletteKind, LucideIcon> = {
  command: Command,
  link: Link2,
  project: FolderOpen,
  music: Music,
  context: Layers,
};

const STEPS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

interface RowProps {
  entry: PaletteEntry;
  icon: LucideIcon;
  active: boolean;
  activeRef: Ref<HTMLLIElement>;
  onHover: () => void;
  onRun: () => void;
}

function PaletteRow({ entry, icon: Icon, active, activeRef, onHover, onRun }: RowProps) {
  return (
    <PanelOption
      ref={active ? activeRef : undefined}
      selected={active}
      lead={<Icon size={16} aria-hidden="true" />}
      data-stage={`palette:${entry.command.toLowerCase().replace(/[^a-z0-9:]+/g, "-")}`}
      data-stage-label={entry.label}
      onMouseMove={onHover}
      onClick={onRun}
    >
      <span className="grow-text">{entry.label}</span>
      {entry.detail && <span className="o3 palette-detail">{entry.detail}</span>}
      <KeyCaps binding={entry.shortcut} />
      {entry.checked && <Check size={14} className="palette-check" aria-label="Current" />}
    </PanelOption>
  );
}

/** One button per prefix; the active one clears it again. */
function PrefixFooter({ prefixes, active, onPick }: { prefixes: PalettePrefix[]; active: PalettePrefix | null; onPick: (text: string) => void }) {
  return (
    <>
      {prefixes.map((candidate) => {
        const on = active?.char === candidate.char;
        return (
          <button
            key={candidate.char}
            type="button"
            tabIndex={-1}
            className={on ? "palette-prefix on" : "palette-prefix"}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(on ? "" : candidate.char)}
          >
            <PanelKey>{candidate.char}</PanelKey>
            {candidate.label}
          </button>
        );
      })}
    </>
  );
}

/** Says why nothing shows, only once something is typed; a prefix that narrowed everything away offers to drop it. */
function EmptyResults({ typed, prefix, onClear }: { typed: string; prefix: PalettePrefix | null; onClear: (text: string) => void }) {
  const text = (prefix ? typed.slice(prefix.char.length) : typed).trim();
  if (!prefix && !text) return null;
  const group = prefix?.label.toLowerCase();
  let message = "No results.";
  if (prefix) message = text ? `No ${group} match “${text}”.` : `No ${group} yet.`;
  return (
    <li role="presentation" className="panel-empty">
      {message}
      {prefix && (
        <button type="button" tabIndex={-1} className="link-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => onClear(text)}>
          Search All Groups
        </button>
      )}
    </li>
  );
}

/** Everything Daybook can do, searchable; Rust lists and ranks it, a prefix narrows it to one kind. */
export function PaletteView() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PaletteResults | null>(null);
  const [answered, setAnswered] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { ref: activeRef, keyMoved } = useKeyScroll<HTMLLIElement>();

  useEffect(() => {
    let current = true;
    api.paletteQuery(query).then(
      (next) => {
        if (!current) return;
        setResults(next);
        setAnswered(query);
        setActive(0);
        keyMoved();
      },
      (e) => {
        if (current) setError(toAppError(e).message);
      },
    );
    return () => {
      current = false;
    };
  }, [query, keyMoved]);

  const groups = results?.groups ?? [];
  const entries = groups.flatMap((group) => group.entries);
  const starts = groups.map((_, i) => groups.slice(0, i).reduce((sum, group) => sum + group.entries.length, 0));
  const prefix = results?.prefix ?? null;

  const run = (entry: PaletteEntry | undefined) => {
    if (entry) api.paletteRun(entry.command).catch((e) => setError(toAppError(e).message));
  };

  // ↵ while the results for the text still load runs the first of them once they are there, never one of the
  // results before.
  const loading = answered !== query;
  const runWhenLoaded = useRef(false);
  const first = entries[0];
  useEffect(() => {
    if (loading || !runWhenLoaded.current) return;
    runWhenLoaded.current = false;
    run(first);
  });

  const changeQuery = (value: string) => {
    runWhenLoaded.current = false;
    setQuery(value);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const step = STEPS[e.key];
    if (step && entries.length > 0) {
      e.preventDefault();
      setActive((i) => (i + step + entries.length) % entries.length);
      keyMoved();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (e.repeat) return;
      if (loading) runWhenLoaded.current = true;
      else run(entries[active]);
    }
  };

  return (
    <div className="panel-card command-palette">
      <PanelInput
        icon={<Command size={20} aria-hidden="true" />}
        attributes={fieldStage("Search commands", "palette:search")}
        aria-label="Search"
        placeholder={prefix ? `Search ${prefix.label.toLowerCase()}…` : "Search commands, links, projects, music and contexts…"}
        value={query}
        onChange={(e) => changeQuery(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <PanelList highlight={CONTEXT_HIGHLIGHT} className="palette-results" aria-label="Results" data-stage-list="palette:results">
        {groups.map((group, g) => (
          <Fragment key={group.kind}>
            <PanelCaption>{group.heading}</PanelCaption>
            {group.entries.map((entry, i) => {
              const index = starts[g] + i;
              return (
                <PaletteRow
                  key={entry.command}
                  entry={entry}
                  icon={ICONS[group.kind]}
                  active={index === active}
                  activeRef={activeRef}
                  onHover={() => setActive(index)}
                  onRun={() => run(entry)}
                />
              );
            })}
          </Fragment>
        ))}
        {results && entries.length === 0 && answered !== null && <EmptyResults typed={answered} prefix={prefix} onClear={changeQuery} />}
      </PanelList>
      <PanelFooter error={error}>{!error && <PrefixFooter prefixes={results?.prefixes ?? []} active={prefix} onPick={changeQuery} />}</PanelFooter>
    </div>
  );
}
