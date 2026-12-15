import { shownToasts } from "@burrow/ui";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api } from "../../api";
import { resetStore } from "../../state/store";
import { settings } from "../../test/settings";
import { PrivacyPage } from "./PrivacyPage";

const mocked = vi.mocked(api, true);
const commit = async () => null;

describe("PrivacyPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetStore({ settings: settings() });
  });

  it("names where settings, the vault and the tokens are kept", async () => {
    const s = settings({ vault: { ...settings().vault, path: "/Users/example/Obsidian/Demo" } });
    render(<PrivacyPage s={s} set={() => {}} commit={commit} />);
    expect(await screen.findByText("~/Library/Application Support/com.example.daybook")).toBeInTheDocument();
    expect(screen.getByText("~/Obsidian/Demo")).toBeInTheDocument();
    expect(screen.getByText("Login Keychain, service com.example.daybook: slack-token, api-token.")).toBeInTheDocument();
  });

  it("says when no vault is chosen yet", async () => {
    const s = settings({ vault: { ...settings().vault, path: null } });
    render(<PrivacyPage s={s} set={() => {}} commit={commit} />);
    expect(await screen.findByText("None chosen yet.")).toBeInTheDocument();
  });

  it("lists every host Daybook talks to with what it receives", async () => {
    render(<PrivacyPage s={settings()} set={() => {}} commit={commit} />);
    expect(await screen.findByText("chat.example.com")).toBeInTheDocument();
    expect(screen.getByText("Your status text and the channel names you pick.")).toBeInTheDocument();
    expect(screen.getByText("music.example.com")).toBeInTheDocument();
    expect(screen.getByText("The artist names you search for.")).toBeInTheDocument();
  });

  describe("when the info cannot be read", () => {
    it("shows an alert with the reason", async () => {
      mocked.aboutInfo.mockRejectedValueOnce({ kind: "io", message: "Info broke", code: null });
      render(<PrivacyPage s={settings()} set={() => {}} commit={commit} />);
      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Couldn't read what Daybook keeps.");
      expect(alert).toHaveTextContent("Info broke");
    });

    it("reads it again when Try Again is pressed", async () => {
      mocked.aboutInfo.mockRejectedValueOnce({ kind: "io", message: "Info broke", code: null });
      render(<PrivacyPage s={settings()} set={() => {}} commit={commit} />);
      await userEvent.click(await screen.findByRole("button", { name: "Try Again" }));
      expect(await screen.findByText("chat.example.com")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe("action log", () => {
    const logRow = async () => within((await screen.findByText("Action log")).closest(".settings-row") as HTMLElement);

    it("names Actions.log and opens the log folder through app:logs", async () => {
      render(<PrivacyPage s={settings()} set={() => {}} commit={commit} />);
      const row = await logRow();
      expect(row.getByText(/Actions\.log/)).toBeInTheDocument();
      await userEvent.click(row.getByRole("button", { name: "Open Log Folder" }));
      expect(mocked.runCommand).toHaveBeenCalledWith("app:logs");
    });

    it("toasts an error when the log folder can't be opened", async () => {
      mocked.runCommand.mockRejectedValue({ kind: "io", message: "Gone", code: null });
      render(<PrivacyPage s={settings()} set={() => {}} commit={commit} />);
      await userEvent.click((await logRow()).getByRole("button", { name: "Open Log Folder" }));
      await vi.waitFor(() => expect(shownToasts()[0]?.message).toBe("Couldn't open the log folder: Gone"));
    });
  });

  describe("usage log", () => {
    it("shows the switch on while usage is recorded", async () => {
      render(<PrivacyPage s={settings({ recordUsage: true })} set={() => {}} commit={commit} />);
      expect(await screen.findByRole("switch", { name: "Record usage" })).toBeChecked();
    });

    it("saves recordUsage false when the switch is turned off", async () => {
      const set = vi.fn();
      render(<PrivacyPage s={settings({ recordUsage: true })} set={set} commit={commit} />);
      await userEvent.click(await screen.findByRole("switch", { name: "Record usage" }));
      expect(set).toHaveBeenCalledWith({ recordUsage: false });
    });

    it("shows the usage log through app:usageLog", async () => {
      render(<PrivacyPage s={settings()} set={() => {}} commit={commit} />);
      await userEvent.click(await screen.findByRole("button", { name: "Show Usage Log" }));
      expect(mocked.runCommand).toHaveBeenCalledWith("app:usageLog");
    });

    it("toasts an error when the usage log can't be shown", async () => {
      mocked.runCommand.mockRejectedValue({ kind: "io", message: "Gone", code: null });
      render(<PrivacyPage s={settings()} set={() => {}} commit={commit} />);
      await userEvent.click(await screen.findByRole("button", { name: "Show Usage Log" }));
      await vi.waitFor(() => expect(shownToasts()[0]?.message).toBe("Couldn't show the usage log: Gone"));
    });
  });
});
