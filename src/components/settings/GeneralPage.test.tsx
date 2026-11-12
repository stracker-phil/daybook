import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api } from "../../api";
import { resetStore } from "../../state/store";
import { settings } from "../../test/settings";
import { GeneralPage } from "./GeneralPage";

const mocked = vi.mocked(api, true);

describe("GeneralPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.autostartStatus.mockResolvedValue(true);
    resetStore({ settings: settings() });
  });

  it("shows Launch at login as installed and nothing about tools", async () => {
    render(<GeneralPage />);
    expect(await screen.findByRole("switch", { name: "Launch at login" })).toBeChecked();
    expect(screen.queryByRole("heading", { name: "Tools" })).not.toBeInTheDocument();
  });

  it("no longer offers the Accessibility row", () => {
    render(<GeneralPage />);
    expect(screen.queryByText("Accessibility")).not.toBeInTheDocument();
  });
});
