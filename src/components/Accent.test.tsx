import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ACCENTS } from "../api";
import { AccentDot, AccentSwatches } from "./Accent";

const swatchNames = () => within(screen.getByRole("group", { name: "Accent" })).getAllByRole("button").map((b) => b.getAttribute("aria-label"));

describe("AccentSwatches", () => {
  it("offers one swatch per accent hue and no System swatch", () => {
    render(<AccentSwatches value="teal" onChange={() => {}} />);
    expect(swatchNames()).toEqual(ACCENTS.map((a) => `Accent ${a}`));
  });

  it("presses only the swatch of the value", () => {
    render(<AccentSwatches value="teal" onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Accent teal" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: `Accent ${ACCENTS[0]}` })).toHaveAttribute("aria-pressed", "false");
  });

  it("reports the hue of a clicked swatch", async () => {
    const onChange = vi.fn();
    render(<AccentSwatches value={null} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Accent teal" }));
    expect(onChange).toHaveBeenCalledWith("teal");
  });
});

describe("AccentDot", () => {
  it.each(["blue", "no-such-accent"])("renders a dot hidden from assistive technology for the accent %s", (accent) => {
    const { container } = render(<AccentDot accent={accent} shade={3} />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
});
