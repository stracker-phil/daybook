import { Fragment, useState, type KeyboardEvent, type ReactNode } from "react";
import { useFieldListKeys } from "@burrow/ui";
import type { LucideIcon } from "lucide-react";
import { api, toAppError } from "../../api";
import { fieldStage, PanelCaption, PanelFooter, PanelInput, PanelList, PanelOption, type PanelHint } from "./parts";
import { useActiveScroll } from "./useActiveScroll";

export interface CommandRow {
  key: string;
  title: string;
  /** Rows of one group follow each other; the heading shows before the first. */
  group: string;
  /** Matched by the typed words along with the title. */
  detail?: string;
  /** `data-*` attributes, e.g. for Stage. */
  data?: Record<string, string>;
  /** The bus command that opens the row. */
  command: string;
}

/** A row below the matches that does something with the typed text. */
export interface ExtraRow {
  title: string;
  icon: LucideIcon;
  run: () => void;
}

/** The typed text and the selected row's key; a view that swaps the list for something else keeps it. */
export interface ListState {
  query: string;
  selected: string | null;
}

interface ShortcutListViewProps<T extends CommandRow> {
  icon: LucideIcon;
  inputLabel: string;
  placeholder: string;
  label: string;
  rows: T[] | null;
  /** Shown when there are no rows at all. */
  emptyText: string;
  /** Shown when the typed words hide every row. */
  noMatchText: string;
  hints: PanelHint[] | ((selected: T | undefined) => PanelHint[]);
  loadError: string | null;
  /** The list's state when the view keeps it; its own otherwise. */
  state?: ListState;
  onState?: (state: ListState) => void;
  /** A row the typed words may not hide. */
  alwaysShown?: string | null;
  extra?: ExtraRow | null;
  /** The row's detail and buttons, after its title. */
  renderEnd?: (row: T) => ReactNode;
  /** Sees every key first and calls `preventDefault()` on those it handles. */
  onKey?: (e: KeyboardEvent<HTMLInputElement>, selected: T | undefined) => void;
  status?: ReactNode;
}

/** Rows numbered ⌘1…⌘9. */
const SHORTCUT_ROWS = 9;
const EXTRA_KEY = "extra-row";
const keyOf = (key: string) => key;

/** ⌘1…⌘9 as 1…9, else 0; ⌘ alone, so ⌃ and ⌥ combinations stay free. */
function commandDigit(e: KeyboardEvent): number {
  if (!e.metaKey || e.ctrlKey || e.altKey) return 0;
  const digit = Number(/^Digit(\d)$/.exec(e.code)?.[1] ?? e.key);
  return Number.isInteger(digit) && digit >= 1 && digit <= SHORTCUT_ROWS ? digit : 0;
}

function matching<T extends CommandRow>(rows: T[], query: string, alwaysShown?: string | null): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    const text = `${row.title} ${row.detail ?? ""}`.toLowerCase();
    return row.key === alwaysShown || words.every((word) => text.includes(word));
  });
}

/**
 * A filterable list under group headings; the first rows open with ⌘1…⌘9. A click selects a row, a click on the
 * selected one runs its command. Rust closes the overlay.
 */
export function ShortcutListView<T extends CommandRow>(props: ShortcutListViewProps<T>) {
  const { icon: Icon, inputLabel, placeholder, label, rows, emptyText, noMatchText, hints, loadError, alwaysShown, extra, renderEnd, onKey, status } = props;
  const [own, setOwn] = useState<ListState>({ query: "", selected: null });
  const { query, selected } = props.state ?? own;
  const setState = props.onState ?? setOwn;
  const [runError, setRunError] = useState<string | null>(null);
  const shown = matching(rows ?? [], query, alwaysShown);
  const keys = [...shown.map((row) => row.key), ...(extra ? [EXTRA_KEY] : [])];
  const error = runError ?? loadError;

  const select = (key: string | null) => setState({ query, selected: key });
  const open = (row: CommandRow | undefined) => {
    if (row) api.runCommand(row.command).catch((e) => setRunError(toAppError(e).message));
  };
  const listKeys = useFieldListKeys({
    rows: keys,
    idOf: keyOf,
    active: selected ?? alwaysShown ?? null,
    onHighlight: select,
    onEnter: (key) => (key === EXTRA_KEY ? extra?.run() : open(shown.find((row) => row.key === key))),
  });
  const activeRef = useActiveScroll<HTMLLIElement>(listKeys.keyMoves, query);
  const current = listKeys.active;
  const currentRow: T | undefined = shown.find((row) => row.key === current);


  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    onKey?.(e, currentRow);
    if (e.defaultPrevented) return;
    if (listKeys.onKeyDown(e)) return;
    const digit = commandDigit(e);
    if (digit) {
      e.preventDefault();
      open(shown[digit - 1]);
    }
  };

  return (
    <div className="panel-card palette-view">
      <PanelInput
        icon={<Icon size={20} aria-hidden="true" />}
        attributes={fieldStage(placeholder)}
        aria-label={inputLabel}
        placeholder={placeholder}
        value={query}
        onChange={(e) => setState({ query: e.target.value, selected: null })}
        onKeyDown={onKeyDown}
      />
      <PanelList className="shortcut-list" aria-label={label}>
        {rows && keys.length === 0 && <li className="panel-empty">{rows.length === 0 ? emptyText : noMatchText}</li>}
        {shown.map((row, index) => (
          <Fragment key={row.key}>
            {(index === 0 || shown[index - 1].group !== row.group) && <PanelCaption>{row.group}</PanelCaption>}
            <PanelOption
              ref={row.key === current ? activeRef : undefined}
              selected={row.key === current}
              keys={index < SHORTCUT_ROWS ? `⌘${index + 1}` : ""}
              {...row.data}
              // The second click of a double-click lands on the selected row and opens it.
              onClick={() => (row.key === current ? open(row) : select(row.key))}
            >
              <span className="grow-text">{row.title}</span>
              {renderEnd?.(row)}
            </PanelOption>
          </Fragment>
        ))}
        {extra && (
          <PanelOption
            ref={current === EXTRA_KEY ? activeRef : undefined}
            selected={current === EXTRA_KEY}
            keys=""
            onClick={() => (current === EXTRA_KEY ? extra.run() : select(EXTRA_KEY))}
          >
            <extra.icon size={16} aria-hidden="true" />
            <span className="grow-text">{extra.title}</span>
          </PanelOption>
        )}
      </PanelList>
      <PanelFooter hints={typeof hints === "function" ? hints(currentRow) : hints} error={error} status={status} />
    </div>
  );
}
