import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LinkAdder } from "./LinkAdder";

const CANDIDATES = [
  { id: "a", name: "Atlas" },
  { id: "b", name: "Beacon" },
];

function renderAdder() {
  const onAdd = vi.fn();
  render(<LinkAdder candidates={CANDIDATES} label="Project" noun="projects" placeholder="Find…" renderMatch={(item) => item.name} onAdd={onAdd} />);
  return { onAdd, field: screen.getByRole("textbox", { name: "Project" }) };
}

describe("LinkAdder", () => {
  it("adds the highlighted match with Enter and clears the field", async () => {
    const { onAdd, field } = renderAdder();
    await userEvent.type(field, "at{Enter}");
    expect(onAdd.mock.calls).toEqual([[CANDIDATES[0]]]);
    expect(field).toHaveValue("");
  });

  it("does not add for a repeated Enter", async () => {
    const { onAdd, field } = renderAdder();
    await userEvent.type(field, "at");
    fireEvent.keyDown(field, { key: "Enter", repeat: true });
    expect(onAdd).not.toHaveBeenCalled();
    expect(field).toHaveValue("at");
  });
});
