import { useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { api, type OpenTodo, type TodoGroup } from "../../api";
import { fail } from "../../state/requests";
import { useStore } from "../../state/store";

const keyOf = (todo: OpenTodo) => `${todo.file}:${todo.line}:${todo.text}`;

/**
 * Ticking keeps the list still (docs/ux.md → Stable controls): the list freezes at the first tick and a ticked
 * todo stays in its row, checked, until the pointer leaves the list (`release`). A todo whose write failed
 * comes back unchecked.
 */
function useTicking(groups: TodoGroup[] | undefined) {
  const loadHub = useStore((s) => s.loadHub);
  const [frozen, setFrozen] = useState<TodoGroup[] | null>(null);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const mark = (key: string, on: boolean) =>
    setDone((current) => {
      const next = new Set(current);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  const tick = async (todo: OpenTodo) => {
    setFrozen((current) => current ?? groups ?? null);
    mark(keyOf(todo), true);
    try {
      await api.todoComplete(todo);
    } catch (e) {
      mark(keyOf(todo), false);
      fail(e, "Couldn't mark it as done");
    }
    await loadHub();
  };
  const release = () => {
    setFrozen(null);
    setDone(new Set());
  };
  return { frozen, done, tick, release };
}

function TodoRow({ todo, done, onTick }: { todo: OpenTodo; done: boolean; onTick: () => void }) {
  const open = () => void api.todoOpen(todo.file).catch((e) => fail(e, "Couldn't open the note"));
  return (
    <div className="todo-row" data-done={done}>
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-disabled={done}
        className="todo-check"
        aria-label={`Mark “${todo.text}” as done`}
        onClick={done ? undefined : onTick}
      >
        <Check size={12} strokeWidth={3} aria-hidden="true" />
      </button>
      <button type="button" className="todo-open" title="Open the note in Obsidian" onClick={open}>
        <span className="todo-text">{todo.text}</span>
        <span className="todo-detail o3">{todo.detail}</span>
      </button>
    </div>
  );
}

interface GroupProps {
  group: TodoGroup;
  folded: boolean;
  done: ReadonlySet<string>;
  onToggle: () => void;
  onTick: (todo: OpenTodo) => void;
}

function Group({ group, folded, done, onToggle, onTick }: GroupProps) {
  return (
    <section className="todo-group" aria-label={group.label}>
      <button type="button" className="todo-group-head" aria-expanded={!folded} onClick={onToggle}>
        <ChevronRight className="todo-chevron" size={12} aria-hidden="true" />
        {group.label} ({group.todos.filter((todo) => !done.has(keyOf(todo))).length})
      </button>
      {!folded && group.todos.map((todo) => <TodoRow key={keyOf(todo)} todo={todo} done={done.has(keyOf(todo))} onTick={() => onTick(todo)} />)}
    </section>
  );
}

/** The open todos as shown: frozen while ticking, with the ticked ones still in place. */
export function useOpenTodos(groups: TodoGroup[] | undefined) {
  const { frozen, done, tick, release } = useTicking(groups);
  const shown = frozen ?? groups;
  const count = shown?.reduce((sum, group) => sum + group.todos.filter((todo) => !done.has(keyOf(todo))).length, 0) ?? 0;
  return { open: shown, done, count, tick, release };
}

/** The open todos, grouped by their note's section. */
export function TodoList({ groups, done, count, onTick, onRelease }: TodoListProps) {
  const folded = useStore((s) => s.uiState.collapsedTodoGroups);
  const toggle = useStore((s) => s.toggleTodoGroup);
  return (
    <div className="todo-list" onPointerLeave={onRelease}>
      {groups && count === 0 && done.size === 0 && <p className="board-empty o3">Nothing open in your daily notes.</p>}
      {groups?.map((group) => (
        <Group key={group.label} group={group} folded={folded.includes(group.label)} done={done} onToggle={() => toggle(group.label)} onTick={onTick} />
      ))}
    </div>
  );
}

interface TodoListProps {
  groups: TodoGroup[] | undefined;
  done: ReadonlySet<string>;
  count: number;
  onTick: (todo: OpenTodo) => void;
  onRelease: () => void;
}
