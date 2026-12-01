import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { hintKeys } from "../../../test/panelHints";
import { CLOSE_HINT, ESCAPE_HINT, PanelFooter, PanelHintItem } from "./PanelFooter";

describe("PanelFooter", () => {
  it("renders one key cap per key and the label of each hint", () => {
    const { container } = render(
      <PanelFooter
        hints={[
          { keys: ["⌘", "L"], label: "Links" },
          { keys: ["↑", "↓"], label: "Navigate" },
          ESCAPE_HINT,
        ]}
      />,
    );
    expect(container.querySelectorAll("kbd")).toHaveLength(5);
    expect(screen.getByText("⌘")).toBeInTheDocument();
    expect(screen.getByText("L")).toBeInTheDocument();
    expect(screen.getByText("Links")).toBeInTheDocument();
    expect(screen.getByText("Navigate")).toBeInTheDocument();
    expect(screen.getByText("esc")).toBeInTheDocument();
    expect(screen.getByText("Cancel")).toBeInTheDocument();
  });

  it("labels the close hint Close", () => {
    render(<PanelFooter hints={[CLOSE_HINT]} />);
    expect(screen.getByText("Close")).toBeInTheDocument();
  });

  it("shows the status when there is no error", () => {
    render(<PanelFooter status="3 results" />);
    expect(screen.getByText("3 results")).toBeInTheDocument();
  });

  it("shows the error instead of the status", () => {
    render(<PanelFooter status="3 results" error="Disk full" />);
    expect(screen.getByText("Disk full")).toBeInTheDocument();
    expect(screen.queryByText("3 results")).not.toBeInTheDocument();
  });

  it("falls back to the status when the error is null", () => {
    render(<PanelFooter status="Ready" error={null} />);
    expect(screen.getByText("Ready")).toBeInTheDocument();
  });

  it("renders its children", () => {
    render(
      <PanelFooter>
        <button type="button">Prefix</button>
      </PanelFooter>,
    );
    expect(screen.getByRole("button", { name: "Prefix" })).toBeInTheDocument();
  });

  it("is a drag region", () => {
    const { container } = render(<PanelFooter status="Ready" />);
    expect(container.firstElementChild).toHaveAttribute("data-tauri-drag-region", "deep");
  });
});

describe("PanelHintItem", () => {
  it("renders one key cap per key, then the label", () => {
    render(<PanelHintItem keys={["⌘", "L"]} label="Links" />);
    expect(hintKeys("Links")).toEqual(["⌘", "L"]);
  });

  it("is plain text without an action", () => {
    render(<PanelHintItem keys={["↵"]} label="Open" />);
    expect(screen.queryByRole("button", { name: "Open" })).not.toBeInTheDocument();
  });

  it("is a button named by its label that does what its keys do", async () => {
    const onClick = vi.fn();
    render(<PanelHintItem keys={["⌘", "N"]} label="New Link" onClick={onClick} />);
    await userEvent.click(screen.getByRole("button", { name: "New Link" }));
    expect(onClick).toHaveBeenCalled();
    expect(hintKeys("New Link")).toEqual(["⌘", "N"]);
  });

  it("does nothing while disabled", async () => {
    const onClick = vi.fn();
    render(<PanelHintItem keys={["⌘", "E"]} label="Edit" onClick={onClick} disabled />);
    expect(screen.getByRole("button", { name: "Edit" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("leaves the keyboard in the field when clicked, and out of the tab order", async () => {
    render(
      <>
        <input aria-label="Filter" />
        <PanelHintItem keys={["⌘", "E"]} label="Edit" onClick={vi.fn()} />
      </>,
    );
    await userEvent.click(screen.getByLabelText("Filter"));
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Filter")).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Edit" })).not.toHaveFocus();
  });
});
