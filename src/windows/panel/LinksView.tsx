import { useApiResult } from "@burrow/ui";
import { useEffect, useState, type KeyboardEvent } from "react";
import { Link2, Pencil, Plus } from "lucide-react";
import { api, toAppError, type LinkEdit, type LinkItem, type QuickAccess } from "../../api";
import { ruleSummary } from "../../lib/linkRules";
import { useSettings } from "../../lib/useSettings";
import { LinkForm } from "./links/LinkForm";
import type { LinkSeed } from "./links/linkDraft";
import { CLOSE_HINT } from "./parts";
import { ShortcutListView, type CommandRow, type ListState } from "./ShortcutListView";

interface LinkRow extends CommandRow {
  item: LinkItem;
}

const NOW = "Now";
const MORE = "More links";
const EMPTY_LIST: ListState = { query: "", selected: null };
const MOVES: Record<string, 1 | -1> = { ArrowDown: 1, ArrowUp: -1 };

const keyOf = (index: number) => `link:${index}`;

/** The list's data, read again when Settings change. An edit's answer replaces it until then. */
function useLinks() {
  const { data, error, reload } = useApiResult("links", api.linksView, { keepData: true, toError: toAppError });
  const [edited, setEdited] = useState<QuickAccess | null>(null);
  useEffect(() => {
    const unlisten = api.onSettingsChanged(reload);
    return () => void unlisten.then((fn) => fn()).catch(() => {});
  }, [reload]);
  useEffect(() => setEdited(null), [data]);
  return { view: edited ?? data, error: error?.message ?? null, setView: setEdited };
}

/** The links that show now, then every other link; each can be edited and new ones added in place. */
export function LinksView({ adding = false }: { adding?: boolean }) {
  const { view, error: loadError, setView } = useLinks();
  const settings = useSettings();
  const [list, setList] = useState(EMPTY_LIST);
  const [form, setForm] = useState<{ item: LinkItem | null; seed: LinkSeed } | null>(adding ? { item: null, seed: {} } : null);
  const [removed, setRemoved] = useState<LinkItem | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const text = list.query.trim();
  const check = useApiResult(text || null, () => api.linksCheck(text));
  const contexts = (settings?.contexts ?? []).map((context) => ({ id: context.id, title: context.name }));
  const rowsOf = (items: LinkItem[], group: string): LinkRow[] =>
    items.map((item) => ({ key: keyOf(item.index), title: item.title, group, detail: ruleSummary(item.link, contexts), command: item.command, item }));
  const rows = view ? [...rowsOf(view.now, NOW), ...rowsOf(view.more, MORE)] : null;

  const closeForm = () => {
    setForm(null);
    void api.panelKeepOpen(false).catch(() => {});
  };
  const openForm = (item: LinkItem | null, seed: LinkSeed = {}) => {
    setStatus(null);
    setError(null);
    setForm({ item, seed });
  };
  const run = (action: () => Promise<void>) => {
    setError(null);
    action().catch((e) => setError(toAppError(e).message));
  };
  const select = (index: number | null, query: string) => setList({ query, selected: index === null ? null : keyOf(index) });

  /** The typed text as a URL to add, else as a title. A URL some link has selects that link. */
  const addTyped = () =>
    run(async () => {
      const typed = await api.linksCheck(text);
      if (typed.existing !== null) return select(typed.existing, "");
      openForm(null, typed.url && typed.target ? { target: typed.target } : { title: text });
    });
  const saved = (edit: LinkEdit) => {
    const underMore = edit.view.more.some((item) => item.index === edit.index);
    setView(edit.view);
    setRemoved(null);
    setStatus(underMore ? "Saved · shows under More now" : "Saved");
    // A new title may not match the typed words any more.
    select(edit.index, form?.item ? list.query : "");
    closeForm();
  };
  const wasRemoved = (edit: LinkEdit, item: LinkItem) => {
    setView(edit.view);
    setRemoved(item);
    setStatus(null);
    setList(EMPTY_LIST);
    closeForm();
  };
  /** Any edit ends the chance to undo a removal: its position means another place now. */
  const showEdit = (edit: LinkEdit) => {
    setView(edit.view);
    setRemoved(null);
    select(edit.index, "");
  };
  const undo = () => {
    if (!removed) return;
    run(async () => {
      showEdit(await api.linksRestore(removed.index, removed.link));
    });
  };
  const move = (item: LinkItem, step: 1 | -1) =>
    run(async () => {
      showEdit(await api.linksMove(item.index, item.link, step));
    });

  const onKey = (e: KeyboardEvent, selected: LinkRow | undefined) => {
    const item = selected?.item;
    const command = e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey ? e.key.toLowerCase() : null;
    const step = e.altKey && !e.metaKey && !e.ctrlKey ? MOVES[e.key] : undefined;
    if (command === "n") {
      e.preventDefault();
      openForm(null);
    } else if (command === "e" && item) {
      e.preventDefault();
      openForm(item);
    } else if (command === "z" && removed && !list.query) {
      e.preventDefault();
      undo();
    } else if (step) {
      e.preventDefault();
      if (item && !list.query) move(item, step);
    }
  };

  if (form) {
    return (
      <LinkForm
        item={form.item}
        seed={form.seed}
        current={{ context: view?.context ?? null, project: view?.project ?? null }}
        onSaved={saved}
        onRemoved={wasRemoved}
        onCancel={closeForm}
      />
    );
  }

  const typed = check.state === "loaded" ? check.data : null;
  const existing = typed?.url ? typed.existing : null;
  const named = rows?.some((row) => row.title.toLowerCase() === text.toLowerCase());
  const offersAdd = text !== "" && !named && existing === null;
  return (
    <ShortcutListView
      icon={Link2}
      inputLabel="Link"
      placeholder="Open a link…"
      label="Links"
      rows={rows}
      emptyText="No links yet. Paste a URL, or press ⌘N."
      noMatchText="No matching links."
      state={list}
      onState={(next) => {
        setList(next);
        setStatus(null);
      }}
      alwaysShown={existing === null ? null : keyOf(existing)}
      extra={offersAdd ? { title: `Add link “${typed?.url ? typed.title : text}”`, icon: Plus, run: addTyped } : null}
      renderEnd={(row) => (
        <>
          {row.detail && <span className="palette-detail o3">{row.detail}</span>}
          <button
            type="button"
            tabIndex={-1}
            className="icon-btn link-edit"
            aria-label={`Edit ${row.title}`}
            title="Edit (⌘E)"
            onClick={(e) => {
              e.stopPropagation();
              openForm(row.item);
            }}
          >
            <Pencil size={14} aria-hidden="true" />
          </button>
        </>
      )}
      onKey={onKey}
      hints={(selected) => [
        removed ? { keys: ["⌘", "Z"], label: "Undo", onClick: undo } : { keys: ["↑", "↓"], label: "Link" },
        { keys: ["↵"], label: offersAdd && !selected ? "Add" : "Open" },
        {
          keys: ["⌘", "E"],
          label: "Edit",
          disabled: !selected,
          onClick: () => selected && openForm(selected.item),
        },
        { keys: ["⌘", "N"], label: "New Link", onClick: () => openForm(null) },
        CLOSE_HINT,
      ]}
      loadError={error ?? loadError}
      status={removed ? `Removed “${removed.title}”` : status}
    />
  );
}
