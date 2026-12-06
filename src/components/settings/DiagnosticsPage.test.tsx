import { shownToasts } from "@burrow/ui";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, type DiagnosticRow } from "../../api";
import { resetStore } from "../../state/store";
import { DiagnosticsPage } from "./DiagnosticsPage";

const mocked = vi.mocked(api, true);

const row = (patch: Partial<DiagnosticRow> = {}): DiagnosticRow => ({
  label: "Vault",
  value: "Found",
  tone: "ok",
  command: null,
  commandLabel: null,
  ...patch,
});

const showDiagnostics = (rows: DiagnosticRow[], title = "Connections") =>
  mocked.diagnosticsGet.mockResolvedValue({ groups: [{ title, rows }] });

const renderPage = () => render(<DiagnosticsPage />);

describe("DiagnosticsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetStore();
    mocked.diagnosticsGet.mockResolvedValue({ groups: [] });
    mocked.runCommand.mockResolvedValue(undefined);
  });

  describe("diagnostics", () => {
    it("shows each group title as a heading with its rows", async () => {
      mocked.diagnosticsGet.mockResolvedValue({
        groups: [
          { title: "Connections", rows: [row({ label: "Vault", value: "Found" })] },
          { title: "Permissions", rows: [row({ label: "Calendar", value: "Allowed" })] },
        ],
      });
      renderPage();
      expect(await screen.findByRole("heading", { name: "Connections", level: 3 })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Permissions", level: 3 })).toBeInTheDocument();
      expect(screen.getByText("Vault")).toBeInTheDocument();
      expect(screen.getByText("Found")).toBeInTheDocument();
      expect(screen.getByText("Calendar")).toBeInTheDocument();
      expect(screen.getByText("Allowed")).toBeInTheDocument();
    });

    it.each([
      ["ok", "OK"],
      ["warn", "Warning"],
      ["error", "Error"],
      ["info", "Info"],
    ] as const)("marks a %s row with the %s icon", async (tone, name) => {
      showDiagnostics([row({ value: "Some value", tone })]);
      renderPage();
      const value = (await screen.findByText("Some value")).parentElement as HTMLElement;
      expect(within(value).getByRole("img", { name })).toBeInTheDocument();
    });

    it("runs the row's command when its button is clicked", async () => {
      showDiagnostics([row({ tone: "warn", command: "calendar.grant", commandLabel: "Allow Access" })]);
      renderPage();
      await userEvent.click(await screen.findByRole("button", { name: "Allow Access" }));
      expect(mocked.runCommand).toHaveBeenCalledWith("calendar.grant");
    });

    it.each([
      ["no command", { command: null, commandLabel: "Allow Access" }],
      ["no label", { command: "calendar.grant", commandLabel: null }],
      ["neither", { command: null, commandLabel: null }],
    ])("shows no button for a row with %s", async (_name, patch) => {
      showDiagnostics([row(patch)]);
      renderPage();
      await screen.findByText("Found");
      expect(screen.queryAllByRole("button")).toEqual([]);
    });

    it("toasts an error when the command fails", async () => {
      showDiagnostics([row({ tone: "warn", command: "calendar.grant", commandLabel: "Allow Access" })]);
      mocked.runCommand.mockRejectedValue({ kind: "io", message: "Denied", code: null });
      renderPage();
      await userEvent.click(await screen.findByRole("button", { name: "Allow Access" }));
      await vi.waitFor(() => expect(shownToasts()[0]?.message).toBe("Couldn't run Allow Access: Denied"));
    });

    it("reloads when the window gets focus again", async () => {
      showDiagnostics([row({ value: "Missing", tone: "error" })]);
      renderPage();
      expect(await screen.findByText("Missing")).toBeInTheDocument();
      showDiagnostics([row({ value: "Found" })]);
      act(() => {
        fireEvent.focus(window);
      });
      expect(await screen.findByText("Found")).toBeInTheDocument();
      expect(screen.queryByText("Missing")).not.toBeInTheDocument();
    });

    it("shows an alert when the diagnostics cannot be read", async () => {
      mocked.diagnosticsGet.mockRejectedValue({ kind: "io", message: "Diagnostics broke", code: null });
      renderPage();
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Couldn't read the diagnostics.");
      expect(alert).toHaveTextContent("Diagnostics broke");
    });

    it("reads the diagnostics again when Try Again is pressed", async () => {
      mocked.diagnosticsGet.mockRejectedValueOnce({ kind: "io", message: "Diagnostics broke", code: null });
      showDiagnostics([row({ value: "Found" })]);
      renderPage();
      await userEvent.click(await screen.findByRole("button", { name: "Try Again" }));
      expect(await screen.findByText("Found")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  it("shows only the diagnostics, without the action log", async () => {
    showDiagnostics([row()]);
    renderPage();
    await screen.findByText("Found");
    expect(screen.queryByRole("heading", { name: "Action log" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open Log Folder" })).not.toBeInTheDocument();
  });
});
