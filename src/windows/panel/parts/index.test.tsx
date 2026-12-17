import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CLOSE_HINT, ESCAPE_HINT, fieldStage, PanelFooter } from ".";

describe("ESCAPE_HINT and CLOSE_HINT", () => {
  it("show the esc key labelled Cancel and Close in a footer", () => {
    render(<PanelFooter hints={[ESCAPE_HINT, CLOSE_HINT]} />);
    expect(screen.getAllByText("esc")).toHaveLength(2);
    expect(screen.getByText("Cancel")).toBeInTheDocument();
    expect(screen.getByText("Close")).toBeInTheDocument();
  });
});

describe("fieldStage", () => {
  it("anchors the field on panel:input with its label", () => {
    expect(fieldStage("Search")).toEqual({
      "data-stage": "panel:input",
      "data-stage-label": "Search",
      "data-stage-role": "field",
    });
  });

  it("leaves the label out when there is none", () => {
    expect(fieldStage(undefined)).toEqual({ "data-stage": "panel:input", "data-stage-role": "field" });
  });

  it("uses the stage the view names", () => {
    expect(fieldStage("Note", "quick:note")["data-stage"]).toBe("quick:note");
  });
});
