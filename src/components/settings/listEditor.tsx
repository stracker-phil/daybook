import { useState } from "react";
import { ItemActions, moveItem, replaceItem } from "./fields";

let lastKey = 0;
const newKey = () => ++lastKey;

/** The edits of a settings list, each saving the whole list. `key(index)` follows an item through moves and
 *  removals, so a row keeps its state (focus, a draft) when the one above it goes. */
export function useListEditor<T>(list: T[], save: (next: T[]) => void) {
  // An edit's keys wait in `pending` until the saved list arrives, so the rows keep theirs meanwhile.
  const [state, setState] = useState(() => ({ list, keys: list.map(newKey), pending: null as number[] | null }));
  let keys = state.keys;
  if (state.list !== list) {
    keys = state.pending?.length === list.length ? state.pending : list.map((_, i) => state.keys[i] ?? newKey());
    setState({ list, keys, pending: null });
  }
  const expect = (pending: number[]) => setState((current) => ({ ...current, pending }));
  const move = (from: number, to: number) => {
    expect(moveItem(keys, from, to));
    save(moveItem(list, from, to));
  };
  const remove = (index: number) => {
    expect(keys.filter((_, i) => i !== index));
    save(list.filter((_, i) => i !== index));
  };
  return {
    key: (index: number) => keys[index],
    change: (index: number, patch: Partial<T>) => save(replaceItem(list, index, patch)),
    move,
    remove,
    add: (item: T) => {
      expect([...keys, newKey()]);
      save([...list, item]);
    },
    /** The item's ↑ ↓ and, given `removeLabel`, its trash button. */
    actions: (index: number, removeLabel?: string) => (
      <ItemActions index={index} count={list.length} onMove={move} onRemove={removeLabel ? () => remove(index) : undefined} removeLabel={removeLabel} />
    ),
  };
}
