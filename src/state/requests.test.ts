import { Toasts, setUsageRecorder } from "@burrow/ui";
import { act, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../test/apiMock")).createApiMock() }));

import { api } from "../api";
import { installUsage } from "../lib/usage";
import { fail, runBusCommand } from "./requests";

const mocked = vi.mocked(api, true);

describe("fail", () => {
  beforeEach(() => vi.clearAllMocks());

  it("toasts the label and the message, and logs the label and the kind without the message", async () => {
    render(createElement(Toasts));
    act(() => fail({ kind: "notFound", message: "Garden plans.md is missing", code: null }, "Couldn't save"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save: Garden plans.md is missing");
    expect(mocked.logError).toHaveBeenCalledWith("Couldn't save (notFound)");
    expect(JSON.stringify(mocked.logError.mock.calls)).not.toContain("Garden plans");
  });
});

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
