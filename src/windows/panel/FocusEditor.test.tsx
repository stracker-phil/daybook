import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FocusEditor } from "./FocusEditor";

function renderEditor() {
  const callbacks = { onChange: vi.fn(), onConfirm: vi.fn(), onSend: vi.fn() };
  render(<FocusEditor value="- `[ ]` One" projects={[]} {...callbacks} />);
  return { ...callbacks, field: screen.getByRole("textbox", { name: "Focus list" }) };
}

describe("FocusEditor", () => {
  it("sends once for a held ⌘S", () => {
    const { field, onSend } = renderEditor();
    fireEvent.keyDown(field, { key: "s", metaKey: true });
    fireEvent.keyDown(field, { key: "s", metaKey: true, repeat: true });
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("confirms once for a held ⌘↵", () => {
    const { field, onConfirm } = renderEditor();
    fireEvent.keyDown(field, { key: "Enter", metaKey: true });
    fireEvent.keyDown(field, { key: "Enter", metaKey: true, repeat: true });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
