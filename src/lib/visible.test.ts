import { afterEach, describe, expect, it, vi } from "vitest";
import { onShown } from "./visible";

let visibility: { mockReturnValue: (state: "visible" | "hidden") => unknown; mockRestore: () => void } | undefined;

function setVisibility(state: "visible" | "hidden") {
  visibility ??= vi.spyOn(document, "visibilityState", "get");
  visibility.mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("visible", () => {
  afterEach(() => {
    visibility?.mockRestore();
    visibility = undefined;
  });

  describe("onShown", () => {
    it("reloads when the document becomes visible and not when it becomes hidden", () => {
      const reload = vi.fn();
      const stop = onShown(reload);
      setVisibility("hidden");
      expect(reload).not.toHaveBeenCalled();
      setVisibility("visible");
      expect(reload).toHaveBeenCalled();
      stop();
    });

    it("stops reloading once the returned cleanup ran", () => {
      const reload = vi.fn();
      onShown(reload)();
      setVisibility("visible");
      expect(reload).not.toHaveBeenCalled();
    });
  });
});
