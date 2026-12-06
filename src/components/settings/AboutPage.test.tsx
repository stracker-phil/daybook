import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api } from "../../api";
import { AboutPage } from "./AboutPage";

const mocked = vi.mocked(api, true);

describe("AboutPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the name as the header", async () => {
    render(<AboutPage />);
    expect(await screen.findByText("Daybook")).toBeInTheDocument();
  });

  it("shows the version in its row", async () => {
    render(<AboutPage />);
    const value = await screen.findByText("1.2.3");
    expect(value.closest("[data-anchor]")).toHaveAttribute("data-anchor", "about-version");
    expect(value.closest("[data-anchor]")).toHaveTextContent("Version");
  });

  it("shows the data and log folders under the home folder as ~", async () => {
    render(<AboutPage />);
    expect(await screen.findByText("~/Library/Application Support/com.example.daybook")).toBeInTheDocument();
    expect(screen.getByText("~/Library/Logs/com.example.daybook")).toBeInTheDocument();
  });

  it("shows the data folder in Finder", async () => {
    render(<AboutPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Show Data Folder" }));
    expect(mocked.runCommand).toHaveBeenCalledWith("app:data");
  });

  it("opens the log folder", async () => {
    render(<AboutPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Open Log Folder" }));
    expect(mocked.runCommand).toHaveBeenCalledWith("app:logs");
  });

  it("says what went wrong when the folders can't be read", async () => {
    mocked.aboutInfo.mockRejectedValueOnce({ kind: "io", message: "No home folder" });
    render(<AboutPage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't read About.");
    expect(alert).toHaveTextContent("No home folder");
  });

  it("reads the folders again when Try Again is pressed", async () => {
    mocked.aboutInfo.mockRejectedValueOnce({ kind: "io", message: "No home folder", code: null });
    render(<AboutPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("1.2.3")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
