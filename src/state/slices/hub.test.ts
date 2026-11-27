import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, type HubView } from "../../api";
import { resetStore, useStore } from "../store";

const mocked = vi.mocked(api, true);

/** A hub answer that Rust has not given yet. */
function pending() {
  let answer!: (hub: HubView) => void;
  const promise = new Promise<HubView>((resolve) => (answer = resolve));
  return { promise, answer };
}

describe("hub slice", () => {
  let base: HubView;

  beforeEach(async () => {
    vi.clearAllMocks();
    resetStore();
    base = await mocked.hubView();
    vi.clearAllMocks();
  });

  describe("loadHub", () => {
    it("loads the hub once for a single call", async () => {
      mocked.hubView.mockResolvedValue({ ...base, title: "Good morning" });
      await useStore.getState().loadHub();
      expect(useStore.getState().hub?.title).toBe("Good morning");
      expect(mocked.hubView).toHaveBeenCalledTimes(1);
    });

    it("starts no parallel request while one is in flight and loads once more afterwards", async () => {
      const first = pending();
      mocked.hubView.mockReturnValueOnce(first.promise).mockResolvedValue({ ...base, title: "Newest" });

      const loads = [useStore.getState().loadHub(), useStore.getState().loadHub(), useStore.getState().loadHub()];
      expect(mocked.hubView).toHaveBeenCalledTimes(1);

      first.answer({ ...base, title: "Older" });
      await Promise.all(loads);

      expect(mocked.hubView).toHaveBeenCalledTimes(2);
      expect(useStore.getState().hub?.title).toBe("Newest");
    });

    it("loads again for a call made after the previous load finished", async () => {
      mocked.hubView.mockResolvedValue(base);
      await useStore.getState().loadHub();
      await useStore.getState().loadHub();
      expect(mocked.hubView).toHaveBeenCalledTimes(2);
    });
  });
});
