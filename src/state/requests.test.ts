import { setUsageRecorder } from "@burrow/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../test/apiMock")).createApiMock() }));

import { api } from "../api";
import { installUsage } from "../lib/usage";
import { runBusCommand } from "./requests";

const mocked = vi.mocked(api, true);

describe("failed requests in the usage log", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installUsage();
  });

  afterEach(() => setUsageRecorder(null));

  it("records an error event with the kind only, not the message", async () => {
    mocked.runCommand.mockRejectedValueOnce({ kind: "io", message: "Disk full at /Users/example/Vault", code: null });
    runBusCommand("app:logs", "Couldn't open the log folder");
    await vi.waitFor(() => expect(mocked.usageRecord).toHaveBeenCalledWith({ event: "error", kind: "io" }));
    expect(JSON.stringify(mocked.usageRecord.mock.calls)).not.toContain("Disk full");
  });

  it("records nothing when the request succeeds", async () => {
    runBusCommand("app:logs", "Couldn't open the log folder");
    await vi.waitFor(() => expect(mocked.runCommand).toHaveBeenCalledWith("app:logs"));
    expect(mocked.usageRecord).not.toHaveBeenCalled();
  });
});
