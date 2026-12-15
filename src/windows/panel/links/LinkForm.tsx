import { useApiResult } from "@burrow/ui";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { api, toAppError, type LinkEdit, type LinkItem, type QuickAccess } from "../../../api";
import { useSettings } from "../../../lib/useSettings";
import { PanelChoices, PanelFooter, PanelPrompt, type PanelChoice } from "../parts";
import { FormRow } from "./FormRow";
import { draftOf, draftProblem, linkOf, newDraft, showing, type LinkDraft, type LinkSeed, type Show } from "./linkDraft";
import { LinkRuleRows } from "./LinkRuleRows";
import { NoteSuggestions, useNoteSuggestions } from "./NoteSuggestions";

const SHOW: PanelChoice<Show>[] = [
  { id: "always", label: "Always" },
  { id: "when", label: "When…" },
  { id: "more", label: "Only under More" },
];

interface LinkFormProps {
  /** The link to edit; a new one without it. */
  item: LinkItem | null;
  seed: LinkSeed;
  current: Pick<QuickAccess, "context" | "project">;
  onSaved: (edit: LinkEdit) => void;
  onRemoved: (edit: LinkEdit, item: LinkItem) => void;
  onCancel: () => void;
}

const isTextField = (target: EventTarget) => target instanceof HTMLInputElement;

/** Adds or edits one link. Nothing is saved before ⌘↵, and the first Esc on unsaved changes only warns. */
export function LinkForm({ item, seed, current, onSaved, onRemoved, onCancel }: LinkFormProps) {
  const settings = useSettings();
  const [initial] = useState(() => (item ? draftOf(item.link) : newDraft(seed)));
  const [draft, setDraft] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const busy = useRef(false);
  const check = useApiResult(draft.target, () => api.linksCheck(draft.target), { keepData: true });

  const change = (patch: Partial<LinkDraft>) => {
    setDraft((before) => ({ ...before, ...patch }));
    setError(null);
    setLeaving(false);
  };
  // Only typing offers notes; a picked or saved target doesn't.
  const [noteQuery, setNoteQuery] = useState<string | null>(null);
  const pickNote = (path: string) => {
    change({ target: path });
    setNoteQuery(null);
  };
  const isPath = check.data !== null && !check.data.url;
  const suggestions = useNoteSuggestions(isPath ? noteQuery : null, pickNote);

  // The overlay stays while you copy a URL in another app; the list lets it close again.
  useEffect(() => {
    void api.panelKeepOpen(true).catch(() => {});
  }, []);

  const projects = settings?.projects.map((project) => project.name) ?? [];
  const contexts = settings?.contexts.map((context) => ({ id: context.id, label: context.name })) ?? [];
  const problem = draftProblem(draft) ?? (check.state === "loaded" ? check.data.problem : null);
  const untouched = JSON.stringify(draft) === JSON.stringify(initial);

  const run = async (action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await action();
    } catch (e) {
      const failure = toAppError(e);
      setError(failure.field?.message ?? failure.message);
    } finally {
      busy.current = false;
    }
  };
  const save = () => {
    if (problem) {
      setError(problem);
      return;
    }
    void run(async () => {
      const link = linkOf(draft, item?.link);
      onSaved(await (item ? api.linksReplace(item.index, item.link, link) : api.linksAdd(link)));
    });
  };
  const remove = () => {
    if (item) void run(async () => onRemoved(await api.linksRemove(item.index, item.link), item));
  };
  const cancel = () => {
    if (untouched || leaving) onCancel();
    else setLeaving(true);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.defaultPrevented) return;
    const inNameField = e.target instanceof HTMLElement && e.target.dataset.saves !== undefined;
    if (e.key === "Escape") {
      e.preventDefault();
      cancel();
    } else if (e.key === "Enter" && (e.metaKey || inNameField)) {
      e.preventDefault();
      if (!e.repeat) save();
    } else if (e.key === "Backspace" && e.metaKey && !isTextField(e.target)) {
      e.preventDefault();
      if (!e.repeat) remove();
    }
  };

  const warning = leaving ? "Discard changes? esc again" : draft.target.trim() ? problem : null;
  return (
    <div className="panel-card link-form" tabIndex={-1} onKeyDown={onKeyDown}>
      <PanelPrompt>{item ? "Edit link" : "New link"}</PanelPrompt>
      <div className="link-form-body scroller">
        <FormRow label="URL">
          <input
            className="link-form-text"
            data-saves=""
            aria-label="URL"
            placeholder="https://… or a vault path"
            autoFocus={!item && !seed.target}
            value={draft.target}
            onChange={(e) => {
              change({ target: e.target.value });
              setNoteQuery(e.target.value.trim());
            }}
            onKeyDown={suggestions.onKeyDown}
          />
        </FormRow>
        {suggestions.notes.length > 0 && <NoteSuggestions {...suggestions} onPick={pickNote} />}
        <FormRow label="Title">
          <input
            className="link-form-text"
            data-saves=""
            aria-label="Title"
            placeholder={check.data?.title || "Optional"}
            autoFocus={!!item || !!seed.target}
            onFocus={() => setNoteQuery(null)}
            value={draft.title}
            onChange={(e) => change({ title: e.target.value })}
          />
        </FormRow>
        <FormRow label="Show">
          <PanelChoices label="Show" choices={SHOW} chosen={[draft.show]} onPick={(show) => change(showing(draft, show, current, projects))} />
        </FormRow>
        {draft.show === "when" && <LinkRuleRows draft={draft} contexts={contexts} projects={projects} onChange={change} />}
      </div>
      <PanelFooter
        error={error}
        status={warning}
        hints={[
          ...(item ? [{ keys: ["⌘", "⌫"], label: "Remove", onClick: remove }] : []),
          { keys: ["⌘", "↵"], label: "Save", onClick: save, disabled: !!problem },
          { keys: ["esc"], label: "Cancel", onClick: cancel },
        ]}
      />
    </div>
  );
}
