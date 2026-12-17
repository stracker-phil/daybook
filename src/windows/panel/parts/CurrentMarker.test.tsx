import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CurrentMarker } from "./CurrentMarker";

describe("CurrentMarker", () => {
  it("reads Current", () => {
    render(<CurrentMarker />);
    expect(screen.getByText("Current")).toBeInTheDocument();
  });

  it("takes the colour of the context it is given", () => {
    render(<CurrentMarker context="work" />);
    expect(screen.getByText("Current")).toHaveAttribute("data-context", "work");
  });

  it("names no context when none is given", () => {
    render(<CurrentMarker context={null} />);
    expect(screen.getByText("Current")).not.toHaveAttribute("data-context");
  });
});
