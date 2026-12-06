import { emptyHistory, stepBack, stepForward, visit, type History } from "@burrow/ui";
import { useCallback, useState } from "react";

const RULES = { same: (a: string, b: string) => a === b };

interface Trail {
  /** The result the links were followed from. */
  from: string | null;
  history: History<string>;
}

const fresh = (from: string | null): Trail => ({ from, history: from === null ? emptyHistory() : visit(emptyHistory(), from, 0, RULES) });

/**
 * The preview follows links while the highlight stays on `result`, with back and forward through them.
 * Another result starts over.
 */
export function usePreviewHistory(result: string | null) {
  const [trail, setTrail] = useState<Trail>(() => fresh(result));
  const current = trail.from === result ? trail : fresh(result);
  if (current !== trail) setTrail(current);

  // Stable, so the preview's link renderers stay the same; by a click the trail already belongs to `result`.
  const navigate = useCallback((to: string) => setTrail((t) => ({ ...t, history: visit(t.history, to, 0, RULES) })), []);
  const back = stepBack(current.history);
  const forward = stepForward(current.history);

  return {
    shown: current.history.current,
    navigate,
    canBack: back !== null,
    canForward: forward !== null,
    back: () => {
      if (back) setTrail({ ...current, history: back });
    },
    forward: () => {
      if (forward) setTrail({ ...current, history: forward });
    },
  };
}
