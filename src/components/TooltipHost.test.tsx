import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipHost } from "./TooltipHost";

function renderHost() {
  render(
    <>
      <button type="button" title="Refresh the list" />
      <button type="button" title="Sort the rows">
        Sort
      </button>
      <button type="button" title="Open the settings" aria-label="Settings" />
      <button type="button" title="Close the window" />
      <span>No tip here</span>
      <TooltipHost />
    </>,
  );
}

const iconOnly = () => screen.getByRole("button", { name: "Refresh the list" });
const other = () => screen.getByRole("button", { name: "Close the window" });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TooltipHost", () => {
  it("shows the title as a tooltip once the pointer has rested for 450 ms, not before", async () => {
    renderHost();

    fireEvent.pointerOver(iconOnly());
    await wait(400);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    await wait(50);

    expect(screen.getByRole("tooltip")).toHaveTextContent("Refresh the list");
  });

  it("shows nothing when the pointer leaves before the delay is over", async () => {
    renderHost();

    fireEvent.pointerOver(iconOnly());
    await wait(200);
    fireEvent.pointerOver(screen.getByText("No tip here"));
    await wait(600);

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  describe("the title attribute", () => {
    it("moves to data-tooltip so the native tooltip never shows", () => {
      renderHost();

      fireEvent.pointerOver(iconOnly());

      expect(iconOnly()).not.toHaveAttribute("title");
      expect(iconOnly()).toHaveAttribute("data-tooltip", "Refresh the list");
    });

    it("names an icon-only control that has no name of its own", () => {
      renderHost();

      fireEvent.pointerOver(iconOnly());

      expect(iconOnly()).toHaveAttribute("aria-label", "Refresh the list");
    });

    it("leaves the name of a control with its own text alone", () => {
      renderHost();

      fireEvent.pointerOver(screen.getByRole("button", { name: "Sort" }));

      expect(screen.getByRole("button", { name: "Sort" })).not.toHaveAttribute("aria-label");
    });

    it("leaves an existing aria-label alone", () => {
      renderHost();

      fireEvent.pointerOver(screen.getByRole("button", { name: "Settings" }));

      expect(screen.getByRole("button", { name: "Settings" })).toHaveAttribute("data-tooltip", "Open the settings");
    });
  });

  describe("moving between titled controls", () => {
    it("shows the next tooltip at once while one is showing", async () => {
      renderHost();
      fireEvent.pointerOver(iconOnly());
      await wait(450);

      fireEvent.pointerOver(other());

      expect(screen.getByRole("tooltip")).toHaveTextContent("Close the window");
    });

    it("shows the next tooltip at once shortly after one was hidden", async () => {
      renderHost();
      fireEvent.pointerOver(iconOnly());
      await wait(450);
      fireEvent.pointerOver(screen.getByText("No tip here"));
      await wait(200);

      fireEvent.pointerOver(other());

      expect(screen.getByRole("tooltip")).toHaveTextContent("Close the window");
    });

    it("waits the full delay again once the tooltips have been gone for a while", async () => {
      renderHost();
      fireEvent.pointerOver(iconOnly());
      await wait(450);
      fireEvent.pointerOver(screen.getByText("No tip here"));
      await wait(1000);

      fireEvent.pointerOver(other());

      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });
  });

  it.each([
    ["a press", (el: HTMLElement) => fireEvent.pointerDown(el)],
    ["a key", (el: HTMLElement) => fireEvent.keyDown(el, { key: "a" })],
    ["leaving the control", () => fireEvent.pointerOver(screen.getByText("No tip here"))],
    ["scrolling", (el: HTMLElement) => fireEvent.wheel(el)],
  ])("hides the tooltip on %s", async (_name, hide) => {
    renderHost();
    fireEvent.pointerOver(iconOnly());
    await wait(450);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();

    hide(iconOnly());

    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  // jsdom's selector engine does not reliably match :focus-visible, so keyboard focus can't be driven faithfully here.
  it.skip("shows the tooltip after the delay when a control gets keyboard focus", async () => {
    renderHost();

    act(() => iconOnly().focus());
    await wait(450);

    expect(screen.getByRole("tooltip")).toHaveTextContent("Refresh the list");
  });

  describe("text cut off with an ellipsis", () => {
    const TITLE = "A very long issue title that does not fit";

    /** jsdom has no layout: the element reports the widths a browser would give it. */
    function ellipsis(element: HTMLElement, scrollWidth: number, clientWidth: number) {
      element.style.textOverflow = "ellipsis";
      Object.defineProperty(element, "scrollWidth", { configurable: true, value: scrollWidth });
      Object.defineProperty(element, "clientWidth", { configurable: true, value: clientWidth });
      return element;
    }

    const hover = async (element: Element) => {
      fireEvent.pointerOver(element);
      await wait(450);
    };

    it("shows its full text as the tooltip", async () => {
      render(
        <>
          <span>{TITLE}</span>
          <TooltipHost />
        </>,
      );

      await hover(ellipsis(screen.getByText(TITLE), 300, 100));

      expect(screen.getByRole("tooltip")).toHaveTextContent(TITLE);
    });

    it("shows no tooltip when the text fits", async () => {
      render(
        <>
          <span>{TITLE}</span>
          <TooltipHost />
        </>,
      );

      await hover(ellipsis(screen.getByText(TITLE), 100, 100));

      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });

    it("takes precedence over a title around it", async () => {
      render(
        <>
          <button type="button" title="Open the issue">
            <span>{TITLE}</span>
          </button>
          <TooltipHost />
        </>,
      );

      await hover(ellipsis(screen.getByText(TITLE), 300, 100));

      expect(screen.getByRole("tooltip")).toHaveTextContent(TITLE);
    });

    it("falls back to the title when the text fits", async () => {
      render(
        <>
          <button type="button" title="Open the issue">
            <span>{TITLE}</span>
          </button>
          <TooltipHost />
        </>,
      );

      await hover(ellipsis(screen.getByText(TITLE), 100, 100));

      expect(screen.getByRole("tooltip")).toHaveTextContent("Open the issue");
    });
  });
});
