import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LinkAdder } from "./LinkAdder";

const CANDIDATES = [
  { id: "a", name: "Atlas" },
  { id: "b", name: "Beacon" },
];

const MORE = [...CANDIDATES, { id: "c", name: "Cedar" }, { id: "e", name: "Eden" }];

const matchNames = () => screen.getAllByRole("option").map((o) => o.textContent);
const highlighted = () => screen.getByRole("option", { selected: true }).textContent;

function renderAdder(candidates = CANDIDATES) {
  const onAdd = vi.fn();
  render(<LinkAdder candidates={candidates} label="Project" noun="projects" placeholder="Find…" renderMatch={(item) => item.name} onAdd={onAdd} />);
  return { onAdd, field: screen.getByRole("textbox", { name: "Project" }) };
}

describe("LinkAdder", () => {
  it("adds the highlighted match with Enter and clears the field", async () => {
    const { onAdd, field } = renderAdder();
    await userEvent.type(field, "at{Enter}");
    expect(onAdd.mock.calls).toEqual([[CANDIDATES[0]]]);
    expect(field).toHaveValue("");
  });

  it("lists a name starting with the text before one that only contains it", async () => {
    const { field } = renderAdder(MORE);
    await userEvent.type(field, "e");
    expect(matchNames()).toEqual(["Eden", "Beacon", "Cedar"]);
  });

  it("moves the highlight with the arrows, PageDown, End and Home, and adds the highlighted match", async () => {
    const { onAdd, field } = renderAdder(MORE);
    await userEvent.type(field, "a");
    expect(highlighted()).toBe("Atlas");
    await userEvent.keyboard("{ArrowDown}");
    expect(highlighted()).toBe("Beacon");
    await userEvent.keyboard("{PageDown}");
    expect(highlighted()).toBe("Cedar");
    await userEvent.keyboard("{Home}");
    expect(highlighted()).toBe("Atlas");
    await userEvent.keyboard("{End}{Enter}");
    expect(onAdd.mock.calls).toEqual([[MORE[2]]]);
  });

  it("adds once while Enter is held", async () => {
    const { onAdd, field } = renderAdder();
    await userEvent.type(field, "at");
    fireEvent.keyDown(field, { key: "Enter" });
    fireEvent.keyDown(field, { key: "Enter", repeat: true });
    expect(onAdd.mock.calls).toEqual([[CANDIDATES[0]]]);
  });

  it("does not add for a repeated Enter", async () => {
    const { onAdd, field } = renderAdder();
    await userEvent.type(field, "at");
    fireEvent.keyDown(field, { key: "Enter", repeat: true });
    expect(onAdd).not.toHaveBeenCalled();
    expect(field).toHaveValue("at");
  });
});
