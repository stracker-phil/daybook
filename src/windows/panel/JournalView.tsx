import { useApiResult } from "@burrow/ui";
import { useCallback, useEffect, useState } from "react";
import { api, toAppError, type JournalGroupView, type JournalInfo } from "../../api";
import { JournalForm } from "./JournalForm";
import { CLOSE_HINT, PanelFooter, PanelPrompt, PanelSegmented, type PanelHint } from "./parts";

/** Read on open and again whenever the note or Settings change, so answers typed in Obsidian show. Only the
 *  latest read counts, and a read that works again clears the error. */
function useJournalInfo(): { info: JournalInfo | null; error: string | null } {
  const journal = useApiResult("journal", () => api.journalInfo(), { keepData: true, toError: toAppError });
  const { reload } = journal;
  useEffect(() => {
    const subscriptions = [api.onNoteChanged(reload), api.onSettingsChanged(reload)];
    return () => subscriptions.forEach((subscription) => void subscription.then((unlisten) => unlisten()).catch(() => {}));
  }, [reload]);
  return { info: journal.data, error: journal.error?.message ?? null };
}

/** The group asked for, else the first with open questions, else the first. */
function pick(groups: JournalGroupView[], asked: string | null): JournalGroupView | undefined {
  return groups.find((g) => g.title === asked) ?? groups.find((g) => g.answered < g.total) ?? groups[0];
}

function Unreadable({ message }: { message: string }) {
  return (
    <div className="panel-card journal-view">
      <PanelFooter error={message} hints={[CLOSE_HINT]} />
    </div>
  );
}

/** The journal, one group at a time: ⌘1…⌘n switch groups, ⌘⌫ skips today, answers save as you type. */
export function JournalView({ group: asked }: { group: string | null }) {
  const { info, error: unreadable } = useJournalInfo();
  const [selected, setSelected] = useState(asked);
  const [error, setError] = useState<string | null>(null);
  const groups = info?.groups;
  const active = pick(groups ?? [], selected);
  // Pinned once shown: the answer that completes a group must not move you to the next one mid-sentence.
  if (active && selected !== active.title) setSelected(active.title);

  const canSkip = !!active && active.answered < active.total;
  const shown = active?.title;
  const skip = useCallback(() => {
    if (shown === undefined) return;
    api.runCommand(`journal:skip:${shown}`).then(
      () => api.panelClose(),
      (e) => setError(toAppError(e).message),
    );
  }, [shown]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey && e.key === "Backspace") {
        e.preventDefault();
        if (!e.repeat && canSkip) skip();
        return;
      }
      const digit = /^Digit([1-9])$/.exec(e.code);
      const group = e.metaKey && digit ? groups?.[Number(digit[1]) - 1] : undefined;
      if (!group) return;
      e.preventDefault();
      setSelected(group.title);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [groups, canSkip, skip]);

  if (!info || !groups) return unreadable ? <Unreadable message={unreadable} /> : null;

  const skipHint: PanelHint = { keys: ["⌘", "⌫"], label: "Skip Today", onClick: skip, disabled: !canSkip };
  const groupHints: PanelHint[] = groups.length > 1 ? [{ keys: ["⌘", `1–${groups.length}`], label: "Group" }] : [];
  const hints = [...groupHints, skipHint, CLOSE_HINT];
  return (
    <div className="panel-card journal-view">
      <PanelPrompt className="journal-heading">
        <span>Journal</span>
        {groups.length > 1 && active && (
          <PanelSegmented label="Group" segments={groups.map((g) => ({ id: g.title, label: g.title }))} value={active.title} onPick={setSelected} />
        )}
      </PanelPrompt>
      <div className="journal-body scroller">
        {active ? <JournalForm key={active.title} group={active} onError={setError} /> : <p className="o3">No journal questions yet. Add them in Settings → Journal.</p>}
      </div>
      <PanelFooter hints={hints} error={error} status={info.noteExists ? null : "Saved once today's note exists"} />
    </div>
  );
}
