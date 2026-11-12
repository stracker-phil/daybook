import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, type DiagnosticRow } from "../../api";
import { resetStore, useStore } from "../../state/store";
import { StatusPage } from "./StatusPage";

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

const renderPage = () => render(<StatusPage />);

describe("StatusPage", () => {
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
      expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Open Log Folder"]);
    });

    it("toasts an error when the command fails", async () => {
      showDiagnostics([row({ tone: "warn", command: "calendar.grant", commandLabel: "Allow Access" })]);
      mocked.runCommand.mockRejectedValue({ kind: "io", message: "Denied", code: null });
      renderPage();
      await userEvent.click(await screen.findByRole("button", { name: "Allow Access" }));
      await vi.waitFor(() => expect(useStore.getState().toasts[0]?.message).toBe("Couldn't run Allow Access: Denied"));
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
      expect(await screen.findByRole("alert")).toHaveTextContent("Diagnostics broke");
    });
  });

  describe("action log", () => {
    it("names Actions.log and opens the log folder through app:logs", async () => {
      renderPage();
      expect(await screen.findByRole("heading", { name: "Action log", level: 3 })).toBeInTheDocument();
      expect(screen.getByText("Actions.log")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Open Log Folder" }));
      expect(mocked.runCommand).toHaveBeenCalledWith("app:logs");
    });

    it("toasts an error when the log folder can't be opened", async () => {
      mocked.runCommand.mockRejectedValue({ kind: "io", message: "Gone", code: null });
      renderPage();
      await userEvent.click(await screen.findByRole("button", { name: "Open Log Folder" }));
      await vi.waitFor(() => expect(useStore.getState().toasts[0]?.message).toBe("Couldn't open the log folder: Gone"));
    });
  });
});
