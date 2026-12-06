import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetStore, useStore } from "../state/store";
import { ConfirmHost, ConfirmSheet } from "./ConfirmSheet";

const question = { title: "⌘K is used by “Search”", text: "Give it to “Palette” instead?", action: "Reassign" };

beforeEach(() => {
  resetStore();
});

describe("ConfirmSheet", () => {
  function renderSheet(danger?: boolean) {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<ConfirmSheet {...question} danger={danger} onCancel={onCancel} onConfirm={onConfirm} />);
    return { onCancel, onConfirm };
  }

  it("shows the title and text as an alert dialog", () => {
    renderSheet();
    const dialog = screen.getByRole("alertdialog", { name: question.title });
    expect(dialog).toHaveAccessibleDescription(question.text);
    expect(screen.getByRole("button", { name: "Reassign" })).toBeInTheDocument();
  });

  it("focuses the action button", () => {
    renderSheet();
    expect(screen.getByRole("button", { name: "Reassign" })).toHaveFocus();
  });

  it("cancels from the Cancel button", async () => {
    const { onCancel, onConfirm } = renderSheet();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("cancels on Escape", async () => {
    const { onCancel, onConfirm } = renderSheet();
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("confirms from the action button", async () => {
    const { onCancel, onConfirm } = renderSheet();
    await userEvent.click(screen.getByRole("button", { name: "Reassign" }));
    expect(onConfirm).toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("styles the action button as the primary one by default and as dangerous when it loses something", () => {
    const first = render(<ConfirmSheet {...question} onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.getByRole("button", { name: "Reassign" })).toHaveClass("btn--primary");
    expect(screen.getByRole("button", { name: "Reassign" })).not.toHaveClass("btn--danger");
    first.unmount();
    render(<ConfirmSheet {...question} danger onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.getByRole("button", { name: "Reassign" })).toHaveClass("btn--danger");
    expect(screen.getByRole("button", { name: "Reassign" })).not.toHaveClass("btn--primary");
  });
});

describe("ConfirmHost", () => {
  const ask = (q: Parameters<ReturnType<typeof useStore.getState>["confirm"]>[0] = question) => {
    let answer!: Promise<boolean>;
    act(() => {
      answer = useStore.getState().confirm(q);
    });
    return answer;
  };

  it("shows nothing while no question is open", () => {
    render(<ConfirmHost />);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("shows the asked question and resolves true when the action button is clicked", async () => {
    render(<ConfirmHost />);
    const answer = ask();
    expect(await screen.findByRole("alertdialog", { name: question.title })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reassign" }));
    await expect(answer).resolves.toBe(true);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("resolves false and closes when Cancel is clicked", async () => {
    render(<ConfirmHost />);
    const answer = ask();
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await expect(answer).resolves.toBe(false);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("resolves false and closes on Escape", async () => {
    render(<ConfirmHost />);
    const answer = ask();
    await screen.findByRole("alertdialog");
    await userEvent.keyboard("{Escape}");
    await expect(answer).resolves.toBe(false);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("shows a danger question with a red action button", async () => {
    render(<ConfirmHost />);
    void ask({ ...question, action: "Delete", danger: true });
    expect(await screen.findByRole("button", { name: "Delete" })).toHaveClass("btn--danger");
});

  it("answers the first question false when a second is asked, and shows the second", async () => {
    render(<ConfirmHost />);
    const first = ask();
    const second = ask({ title: "Clear it?", text: "Gone.", action: "Clear" });
    await expect(first).resolves.toBe(false);
    expect(screen.getByRole("alertdialog", { name: "Clear it?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    await expect(second).resolves.toBe(true);
  });
});
