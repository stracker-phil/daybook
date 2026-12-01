import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PanelChoices, type PanelChoice } from "./PanelChoices";

const CHOICES: PanelChoice<string>[] = [
  { id: "a", label: "Alpha" },
  { id: "b", label: "Beta" },
  { id: "c", label: "Gamma" },
];

function renderChoices(props: { chosen?: string[]; disabled?: boolean; onPick?: (id: string) => void } = {}) {
  const onPick = props.onPick ?? vi.fn();
  render(
    <>
      <input aria-label="Before" />
      <PanelChoices label="Letters" choices={CHOICES} chosen={props.chosen ?? []} disabled={props.disabled} onPick={onPick} />
      <input aria-label="After" />
    </>,
  );
  return onPick;
}

const button = (name: string) => screen.getByRole("button", { name });

describe("PanelChoices", () => {
  it("is a labelled group of buttons that are pressed when chosen, several at once", () => {
    renderChoices({ chosen: ["a", "c"] });
    expect(screen.getByRole("group", { name: "Letters" })).toBeInTheDocument();
    expect(button("Alpha")).toHaveAttribute("aria-pressed", "true");
    expect(button("Beta")).toHaveAttribute("aria-pressed", "false");
    expect(button("Gamma")).toHaveAttribute("aria-pressed", "true");
  });

  it("is one tab stop, on the first chosen choice", async () => {
    renderChoices({ chosen: ["b", "c"] });
    screen.getByLabelText("Before").focus();
    await userEvent.tab();
    expect(button("Beta")).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByLabelText("After")).toHaveFocus();
  });

  it("puts the tab stop on the first choice when none is chosen", async () => {
    renderChoices();
    screen.getByLabelText("Before").focus();
    await userEvent.tab();
    expect(button("Alpha")).toHaveFocus();
  });

  describe("arrow keys", () => {
    it("move the focus along the choices and wrap at both ends, without picking", async () => {
      const onPick = renderChoices({ chosen: ["a"] });
      button("Alpha").focus();
      await userEvent.keyboard("{ArrowRight}");
      expect(button("Beta")).toHaveFocus();
      await userEvent.keyboard("{ArrowRight}{ArrowRight}");
      expect(button("Alpha")).toHaveFocus();
      await userEvent.keyboard("{ArrowLeft}");
      expect(button("Gamma")).toHaveFocus();
      expect(onPick).not.toHaveBeenCalled();
    });

    it("carry the tab stop to the choice they moved to", async () => {
      renderChoices({ chosen: ["a"] });
      button("Alpha").focus();
      await userEvent.keyboard("{ArrowRight}");
      await userEvent.tab();
      expect(screen.getByLabelText("After")).toHaveFocus();
      await userEvent.tab({ shift: true });
      expect(button("Beta")).toHaveFocus();
    });

    it("are left alone together with ⌘", async () => {
      renderChoices({ chosen: ["a"] });
      button("Alpha").focus();
      await userEvent.keyboard("{Meta>}{ArrowRight}{/Meta}");
      expect(button("Alpha")).toHaveFocus();
    });
  });

  it("picks the focused choice with Space", async () => {
    const onPick = renderChoices({ chosen: ["a"] });
    button("Alpha").focus();
    await userEvent.keyboard("{ArrowRight}");
    await userEvent.keyboard(" ");
    expect(onPick).toHaveBeenCalledWith("b");
  });

  it("picks the clicked choice, and the tab stop follows it", async () => {
    const onPick = renderChoices({ chosen: ["a"] });
    await userEvent.click(button("Gamma"));
    expect(onPick).toHaveBeenCalledWith("c");
    screen.getByLabelText("Before").focus();
    await userEvent.tab();
    expect(button("Gamma")).toHaveFocus();
  });

  it("leaves the keyboard in the field when a choice is clicked", async () => {
    renderChoices();
    await userEvent.click(screen.getByLabelText("Before"));
    await userEvent.click(button("Beta"));
    expect(screen.getByLabelText("Before")).toHaveFocus();
  });

  it("picks nothing while disabled", async () => {
    const onPick = renderChoices({ disabled: true });
    expect(button("Alpha")).toBeDisabled();
    await userEvent.click(button("Alpha"));
    expect(onPick).not.toHaveBeenCalled();
  });
});
