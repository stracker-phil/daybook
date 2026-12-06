import { shownToasts } from "@burrow/ui";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, EMPTY_UI_STATE, type OpenTodo, type TodoGroup } from "../../api";
import { flushUiState, resetStore, useStore } from "../../state/store";
import { Inspector } from "./Inspector";

const mocked = vi.mocked(api, true);

const todo = (text: string, patch: Partial<OpenTodo> = {}): OpenTodo => ({ text, detail: "Mon 19 Oct", date: "2026-10-19", file: "Daily/2026-10-19.md", line: 4, ...patch });
const group = (label: string, todos: OpenTodo[]): TodoGroup => ({ label, todos });

async function renderInspector(todos: TodoGroup[] | null, collapsed: string[] = []) {
  const hub = { ...(await api.hubView()), todos: todos ?? [] };
  resetStore({ hub: todos ? hub : null, uiState: { ...EMPTY_UI_STATE, collapsedTodoGroups: collapsed } });
  render(<Inspector />);
}

describe("Inspector", () => {
  beforeEach(() => vi.clearAllMocks());

  afterEach(() => flushUiState());

  it("titles the column with the number of open todos across all groups", async () => {
    await renderInspector([group("Today", [todo("Write report"), todo("Call Sam")]), group("Last week", [todo("Pay invoice")])]);
    expect(screen.getByText("3 open")).toBeInTheDocument();
  });

  it("says nothing is open when no group has a todo", async () => {
    await renderInspector([]);
    expect(screen.getByText("0 open")).toBeInTheDocument();
    expect(screen.getByText("Nothing open in your daily notes.")).toBeInTheDocument();
  });

  it("shows a generic title and no empty text before the hub arrived", async () => {
    await renderInspector(null);
    expect(screen.getByText("Todos")).toBeInTheDocument();
    expect(screen.queryByText("Nothing open in your daily notes.")).not.toBeInTheDocument();
  });

  it("lists each group as a section with its label and count", async () => {
    await renderInspector([group("Today", [todo("Write report"), todo("Call Sam")]), group("Last week", [todo("Pay invoice")])]);
    expect(within(screen.getByRole("region", { name: "Today" })).getByRole("button", { name: "Today (2)" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Last week (1)" })).toBeInTheDocument();
  });

  it("shows the text and the detail of a todo", async () => {
    await renderInspector([group("Today", [todo("Write report", { detail: "Sat 24 Oct" })])]);
    const row = screen.getByRole("button", { name: /Write report/ });
    expect(row).toHaveTextContent("Sat 24 Oct");
  });

  it("opens the note of a clicked todo", async () => {
    await renderInspector([group("Today", [todo("Write report", { file: "Daily/2026-10-24.md" }), todo("Call Sam")])]);
    await userEvent.click(screen.getByRole("button", { name: /Write report/ }));
    expect(mocked.todoOpen).toHaveBeenCalledWith("Daily/2026-10-24.md");
  });

  it("toasts when the note cannot be opened", async () => {
    mocked.todoOpen.mockRejectedValueOnce({ kind: "io", message: "Obsidian missing", code: null });
    await renderInspector([group("Today", [todo("Write report")])]);
    await userEvent.click(screen.getByRole("button", { name: /Write report/ }));
    await vi.waitFor(() => expect(shownToasts().map((t) => t.message).join()).toContain("Obsidian missing"));
  });

  describe("ticking", () => {
    const checkbox = (text: string) => screen.getByRole("checkbox", { name: `Mark “${text}” as done` });
    const reloaded = async (todos: TodoGroup[]) => ({ ...(await api.hubView()), todos });

    it("writes the todo's note, line and text through todoComplete and reloads the hub", async () => {
      await renderInspector([group("Today", [todo("Write report", { file: "Daily/2026-10-24.md", line: 7 }), todo("Call Sam")])]);
      mocked.hubView.mockClear();
      await userEvent.click(checkbox("Write report"));
      expect(mocked.todoComplete).toHaveBeenCalledWith(expect.objectContaining({ file: "Daily/2026-10-24.md", line: 7, text: "Write report" }));
      await vi.waitFor(() => expect(mocked.hubView).toHaveBeenCalledTimes(1));
    });

    it("keeps the ticked todo in its row, checked, while the write is pending", async () => {
      await renderInspector([group("Today", [todo("Write report"), todo("Call Sam")])]);
      mocked.todoComplete.mockReturnValueOnce(new Promise(() => {}));
      await userEvent.click(checkbox("Write report"));
      expect(screen.getByText("Write report")).toBeInTheDocument();
      expect(checkbox("Write report")).toHaveAttribute("aria-checked", "true");
      expect(checkbox("Call Sam")).toHaveAttribute("aria-checked", "false");
    });

    it("lowers the open count and the group count right after the tick", async () => {
      await renderInspector([group("Today", [todo("Write report"), todo("Call Sam")])]);
      mocked.todoComplete.mockReturnValueOnce(new Promise(() => {}));
      await userEvent.click(checkbox("Write report"));
      expect(screen.getByText("1 open")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Today (1)" })).toBeInTheDocument();
    });

    it("keeps a ticked todo checked and disabled when it is clicked again", async () => {
      await renderInspector([group("Today", [todo("Write report")])]);
      mocked.todoComplete.mockReturnValueOnce(new Promise(() => {}));
      await userEvent.click(checkbox("Write report"));
      await userEvent.click(checkbox("Write report"));
      expect(checkbox("Write report")).toHaveAttribute("aria-checked", "true");
      expect(checkbox("Write report")).toHaveAttribute("aria-disabled", "true");
    });

    it("keeps the list unchanged while the pointer stays inside, even after the hub reloads without the todo", async () => {
      await renderInspector([group("Today", [todo("Write report"), todo("Call Sam")])]);
      mocked.hubView.mockResolvedValueOnce(await reloaded([group("Today", [todo("Call Sam")])]));
      await userEvent.click(checkbox("Write report"));
      await vi.waitFor(() => expect(useStore.getState().hub?.todos[0].todos).toHaveLength(1));
      expect(screen.getByText("Write report")).toBeInTheDocument();
      expect(checkbox("Write report")).toHaveAttribute("aria-checked", "true");
      expect(screen.getByText("1 open")).toBeInTheDocument();
    });

    it("removes the ticked todo once the pointer leaves the list and the hub no longer has it", async () => {
      await renderInspector([group("Today", [todo("Write report"), todo("Call Sam")])]);
      mocked.hubView.mockResolvedValueOnce(await reloaded([group("Today", [todo("Call Sam")])]));
      await userEvent.click(checkbox("Write report"));
      await vi.waitFor(() => expect(useStore.getState().hub?.todos[0].todos).toHaveLength(1));
      await userEvent.unhover(checkbox("Write report"));
      expect(screen.queryByText("Write report")).not.toBeInTheDocument();
      expect(screen.getByText("Call Sam")).toBeInTheDocument();
      expect(screen.getByText("1 open")).toBeInTheDocument();
    });

    it("drops a group its last todo left once the pointer leaves the list", async () => {
      await renderInspector([group("Today", [todo("Write report")]), group("Last week", [todo("Pay invoice")])]);
      mocked.hubView.mockResolvedValueOnce(await reloaded([group("Last week", [todo("Pay invoice")])]));
      await userEvent.click(checkbox("Write report"));
      await vi.waitFor(() => expect(useStore.getState().hub?.todos).toHaveLength(1));
      expect(screen.getByRole("region", { name: "Today" })).toBeInTheDocument();
      await userEvent.unhover(checkbox("Write report"));
      expect(screen.queryByRole("region", { name: "Today" })).not.toBeInTheDocument();
      expect(screen.getByRole("region", { name: "Last week" })).toBeInTheDocument();
    });

    it("toasts and brings the todo back unchecked when the note cannot be written", async () => {
      const groups = [group("Today", [todo("Write report")])];
      await renderInspector(groups);
      mocked.todoComplete.mockRejectedValueOnce({ kind: "io", message: "The line changed", code: null });
      mocked.hubView.mockResolvedValueOnce(await reloaded(groups));
      await userEvent.click(checkbox("Write report"));
      await vi.waitFor(() => expect(shownToasts().map((t) => t.message).join()).toContain("Couldn't mark it as done"));
      await vi.waitFor(() => expect(checkbox("Write report")).toHaveAttribute("aria-checked", "false"));
      expect(screen.getByText("1 open")).toBeInTheDocument();
    });

    it("still opens the note when the text is clicked, without ticking", async () => {
      await renderInspector([group("Today", [todo("Write report", { file: "Daily/2026-10-24.md" })])]);
      await userEvent.click(screen.getByRole("button", { name: /Write report/ }));
      expect(mocked.todoOpen).toHaveBeenCalledWith("Daily/2026-10-24.md");
      expect(mocked.todoComplete).not.toHaveBeenCalled();
    });
  });

  describe("Activity tab", () => {
    async function renderWithTabs(tab: "todos" | "activity", activityTab = true) {
      const hub = { ...(await api.hubView()), todos: [group("Today", [todo("Write report")])], activityTab };
      resetStore({ hub, uiState: { ...EMPTY_UI_STATE, inspectorTab: tab } });
      render(<Inspector />);
    }

    const tabSwitch = () => screen.queryByRole("group", { name: "Inspector tab" });

    it("offers the Todos and Activity switch when Rust offers the tab", async () => {
      await renderWithTabs("todos");
      const buttons = within(tabSwitch()!).getAllByRole("button");
      expect(buttons.map((b) => b.textContent)).toEqual(["Todos", "Activity"]);
      expect(within(tabSwitch()!).getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "true");
    });

    it("shows no switch and the todos when the tab is not offered, even if Activity was saved", async () => {
      await renderWithTabs("activity", false);
      expect(tabSwitch()).not.toBeInTheDocument();
      expect(screen.getByText("1 open")).toBeInTheDocument();
      expect(screen.getByText("Write report")).toBeInTheDocument();
    });

    it("titles the column Activity and hides the todos on the Activity tab", async () => {
      await renderWithTabs("activity");
      expect(screen.getByText("Activity", { selector: ":not(button)" })).toBeInTheDocument();
      expect(screen.queryByText("1 open")).not.toBeInTheDocument();
      expect(screen.queryByText("Write report")).not.toBeInTheDocument();
    });

    it("switches to the todos and back to the title with the count", async () => {
      await renderWithTabs("activity");
      await userEvent.click(within(tabSwitch()!).getByRole("button", { name: "Todos" }));
      expect(screen.getByText("1 open")).toBeInTheDocument();
      expect(screen.getByText("Write report")).toBeInTheDocument();
    });

    it("saves the chosen tab after the debounce", async () => {
      await renderWithTabs("todos");
      await userEvent.click(within(tabSwitch()!).getByRole("button", { name: "Activity" }));
      await vi.waitFor(() => expect(mocked.setUiState).toHaveBeenCalledWith(expect.objectContaining({ inspectorTab: "activity" })), { timeout: 2000 });
    });

    it("presses the saved tab and saves the other one when it is clicked", async () => {
      await renderWithTabs("activity");
      const switchGroup = within(tabSwitch()!);
      expect(switchGroup.getByRole("button", { name: "Activity" })).toHaveAttribute("aria-pressed", "true");
      expect(switchGroup.getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "false");
      await userEvent.click(switchGroup.getByRole("button", { name: "Todos" }));
      expect(switchGroup.getByRole("button", { name: "Todos" })).toHaveAttribute("aria-pressed", "true");
      await vi.waitFor(() => expect(mocked.setUiState).toHaveBeenCalledWith(expect.objectContaining({ inspectorTab: "todos" })), { timeout: 2000 });
    });

    it("runs the TimeTracker command from the header button on the Activity tab", async () => {
      await renderWithTabs("activity");
      await userEvent.click(screen.getByRole("button", { name: "Open in TimeTracker" }));
      expect(mocked.runCommand).toHaveBeenCalledWith("timetracker:show");
    });

    it("has no TimeTracker header button on the Todos tab", async () => {
      await renderWithTabs("todos");
      expect(screen.queryByRole("button", { name: "Open in TimeTracker" })).not.toBeInTheDocument();
    });
  });

  describe("folding", () => {
    it("hides the todos of a clicked group and keeps the other groups open", async () => {
      await renderInspector([group("Today", [todo("Write report")]), group("Last week", [todo("Pay invoice")])]);
      await userEvent.click(screen.getByRole("button", { name: "Today (1)" }));
      expect(screen.getByRole("button", { name: "Today (1)" })).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByText("Write report")).not.toBeInTheDocument();
      expect(screen.getByText("Pay invoice")).toBeInTheDocument();
    });

    it("shows the todos again when the group is clicked twice", async () => {
      await renderInspector([group("Today", [todo("Write report")])]);
      await userEvent.click(screen.getByRole("button", { name: "Today (1)" }));
      await userEvent.click(screen.getByRole("button", { name: "Today (1)" }));
      expect(screen.getByText("Write report")).toBeInTheDocument();
    });

    it("starts folded for a group saved as collapsed", async () => {
      await renderInspector([group("Today", [todo("Write report")]), group("Last week", [todo("Pay invoice")])], ["Last week"]);
      expect(screen.getByRole("button", { name: "Last week (1)" })).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByText("Pay invoice")).not.toBeInTheDocument();
      expect(screen.getByText("Write report")).toBeInTheDocument();
    });

    it("saves the folded groups after the debounce", async () => {
      await renderInspector([group("Today", [todo("Write report")])]);
      await userEvent.click(screen.getByRole("button", { name: "Today (1)" }));
      expect(mocked.setUiState).not.toHaveBeenCalled();
      await vi.waitFor(() => expect(mocked.setUiState).toHaveBeenCalledWith(expect.objectContaining({ collapsedTodoGroups: ["Today"] })), { timeout: 2000 });
    });

    it("keeps counting the todos of a folded group in the title", async () => {
      await renderInspector([group("Today", [todo("Write report"), todo("Call Sam")])], ["Today"]);
      expect(screen.getByText("2 open")).toBeInTheDocument();
    });
  });
});
