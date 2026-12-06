import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { useKeyScroll } from "./listKeys";

function Rows() {
  const [active, setActive] = useState(0);
  const { ref, keyMoved } = useKeyScroll<HTMLLIElement>();
  return (
    <>
      <ul>
        {["one", "two", "three"].map((name, i) => (
          <li key={name} ref={i === active ? ref : undefined}>
            {name}
          </li>
        ))}
      </ul>
      <button onClick={() => setActive(1)}>Highlight Without Key</button>
      <button
        onClick={() => {
          setActive(2);
          keyMoved();
        }}
      >
        Highlight With Key
      </button>
    </>
  );
}

describe("useKeyScroll", () => {
  const scrollIntoView = vi.fn();
  let scrolled: () => (string | null)[];

  beforeEach(() => {
    scrollIntoView.mockReset();
    scrolled = () => scrollIntoView.mock.contexts.map((el) => (el as HTMLElement).textContent);
    Element.prototype.scrollIntoView = scrollIntoView;
  });

  afterEach(() => {
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  });

  it("scrolls nothing before a key has moved", () => {
    render(<Rows />);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("does not scroll when the highlight changes without keyMoved", () => {
    render(<Rows />);
    act(() => screen.getByRole("button", { name: "Highlight Without Key" }).click());
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("scrolls the newly highlighted row into view after keyMoved, nearest edge only", () => {
    render(<Rows />);
    act(() => screen.getByRole("button", { name: "Highlight With Key" }).click());
    expect(scrolled()).toEqual(["three"]);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
  });
});
