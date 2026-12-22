import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../test/apiMock")).createApiMock() }));

import { api } from "../api";
import { RailWindowRoot } from "./RailWindowRoot";

const mocked = vi.mocked(api, true);

function Bomb(): never {
  throw new Error("Demo failure");
}

describe("RailWindowRoot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => vi.restoreAllMocks());

  it("renders its children while nothing fails", () => {
    render(
      <RailWindowRoot source="rail">
        <p>All fine</p>
      </RailWindowRoot>,
    );
    expect(screen.getByText("All fine")).toBeInTheDocument();
  });

  it("shows the crash screen and logs the crash when a child throws", () => {
    render(
      <RailWindowRoot source="rail">
        <Bomb />
      </RailWindowRoot>,
    );
    expect(screen.getByRole("heading", { name: "Something went wrong" })).toBeInTheDocument();
    expect(mocked.logError).toHaveBeenCalledWith(expect.stringContaining("Demo failure"));
  });

  it("opens the log folder from Open Log Folder", async () => {
    render(
      <RailWindowRoot source="rail">
        <Bomb />
      </RailWindowRoot>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open Log Folder" }));
    expect(mocked.openLogFolder).toHaveBeenCalled();
  });

  it("logs an uncaught error by source and kind, without its message", () => {
    render(
      <RailWindowRoot source="rail">
        <p>All fine</p>
      </RailWindowRoot>,
    );
    const event = new Event("unhandledrejection") as Event & { reason: unknown };
    event.reason = { kind: "notFound", message: "Garden plans.md is missing", code: null };
    act(() => void window.dispatchEvent(event));
    expect(mocked.logError).toHaveBeenCalledWith("rail: uncaught error (notFound)");
    expect(JSON.stringify(mocked.logError.mock.calls)).not.toContain("Garden plans");
  });
});
