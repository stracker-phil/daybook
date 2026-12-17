import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PanelKey } from "./PanelKey";

describe("PanelKey", () => {
  it("shows its key as a keyboard cap", () => {
    render(<PanelKey>⌘</PanelKey>);
    expect(screen.getByText("⌘").tagName).toBe("KBD");
  });
});
