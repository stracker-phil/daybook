import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Modal } from "./Modal";

describe("Modal", () => {
  it("is a dialog by default", () => {
    render(
      <Modal onClose={() => {}} label="Settings">
        <button type="button">Close</button>
      </Modal>,
    );
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("is an alert dialog with its description when asked", () => {
    render(
      <Modal onClose={() => {}} role="alertdialog" label="Sure?" describedBy="why">
        <p id="why">Because it is lost otherwise.</p>
      </Modal>,
    );
    const dialog = screen.getByRole("alertdialog", { name: "Sure?" });
    expect(dialog).toHaveAccessibleDescription("Because it is lost otherwise.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
