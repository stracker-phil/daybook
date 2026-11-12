import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { resetStore } from "../../state/store";
import { settings } from "../../test/settings";
import { PrivacyPage } from "./PrivacyPage";

describe("PrivacyPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetStore({ settings: settings() });
  });

  it("names where settings, the vault and the tokens are kept", async () => {
    const s = settings({ vault: { ...settings().vault, path: "/Users/example/Obsidian/Demo" } });
    render(<PrivacyPage s={s} set={() => {}} />);
    expect(await screen.findByText("~/Library/Application Support/com.example.daybook")).toBeInTheDocument();
    expect(screen.getByText("~/Obsidian/Demo")).toBeInTheDocument();
    expect(screen.getByText("Login Keychain, service com.example.daybook: slack-token, api-token.")).toBeInTheDocument();
  });

  it("says when no vault is chosen yet", async () => {
    const s = settings({ vault: { ...settings().vault, path: null } });
    render(<PrivacyPage s={s} set={() => {}} />);
    expect(await screen.findByText("None chosen yet.")).toBeInTheDocument();
  });

  it("lists every host Daybook talks to with what it receives", async () => {
    render(<PrivacyPage s={settings()} set={() => {}} />);
    expect(await screen.findByText("chat.example.com")).toBeInTheDocument();
    expect(screen.getByText("Your status text and the channel names you pick.")).toBeInTheDocument();
    expect(screen.getByText("music.example.com")).toBeInTheDocument();
    expect(screen.getByText("The artist names you search for.")).toBeInTheDocument();
  });
});
