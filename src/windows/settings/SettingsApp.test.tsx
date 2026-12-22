import { WindowRoot } from "@burrow/ui";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api } from "../../api";
import { reportUncaught } from "../../state/requests";
import { resetStore, useStore } from "../../state/store";
import { events } from "../../test/apiMock";
import { settings } from "../../test/settings";
import { SettingsApp } from "./SettingsApp";

const mocked = vi.mocked(api, true);

/** Renders the Settings window as Rust opens it, at `search` (e.g. `?page=vault`). */
async function renderSettings(search = "") {
  window.history.pushState({}, "", `/${search}`);
  resetStore();
  render(
    <WindowRoot onError={reportUncaught}>
      <SettingsApp />
    </WindowRoot>,
  );
  await screen.findByRole("navigation", { name: "Settings pages" });
  await vi.waitFor(() => expect(events.listening("open_settings")).toBeGreaterThan(0));
  // This window's own load must be done: a stale load of an earlier test could have filled the store already.
  await mocked.getSettings.mock.results[0].value;
  await mocked.getKeybindings.mock.results[0].value;
  await act(async () => {});
}

function openSettingsEvent(page: string) {
  events.emit("open_settings", page);
}

describe("SettingsApp", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => window.history.pushState({}, "", "/"));

  it("opens on the first page without a page in the address", async () => {
    await renderSettings();
    expect(screen.getByRole("heading", { name: "Connections", level: 2 })).toBeInTheDocument();
  });

  it("opens Connections for the former page calendar in the address", async () => {
    await renderSettings("?page=calendar");
    expect(screen.getByRole("heading", { name: "Connections", level: 2 })).toBeInTheDocument();
  });

  it("opens Connections for an open_settings event naming slack", async () => {
    await renderSettings("?page=appearance");
    openSettingsEvent("slack");
    expect(await screen.findByRole("heading", { name: "Connections", level: 2 })).toBeInTheDocument();
  });

  it("dims the page while the window is not focused", async () => {
    await renderSettings();
    const hasFocus = vi.spyOn(document, "hasFocus").mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event("blur")));
    expect(document.documentElement).toHaveAttribute("data-window-blurred");
    hasFocus.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(document.documentElement).not.toHaveAttribute("data-window-blurred");
    hasFocus.mockRestore();
  });

  it("opens on the page named in the address", async () => {
    await renderSettings("?page=appearance");
    expect(screen.getByRole("heading", { name: "Appearance", level: 2 })).toBeInTheDocument();
  });

  it("falls back to the first page for an unknown page in the address", async () => {
    await renderSettings("?page=nonsense");
    expect(screen.getByRole("heading", { name: "Connections", level: 2 })).toBeInTheDocument();
  });

  it("shows the page of an open_settings event", async () => {
    await renderSettings("?page=connections");
    openSettingsEvent("contexts");
    expect(await screen.findByRole("heading", { name: "Contexts", level: 2 })).toBeInTheDocument();
  });

  it("follows the navigation after an event moved it", async () => {
    await renderSettings();
    openSettingsEvent("contexts");
    await userEvent.click(screen.getByRole("button", { name: "General" }));
    expect(await screen.findByRole("heading", { name: "General", level: 2 })).toBeInTheDocument();
  });

  it("applies the settings the backend announces as saved", async () => {
    await renderSettings();
    await vi.waitFor(() => expect(events.listening("settings_changed")).toBeGreaterThan(0));
    events.emit("settings_changed", settings({ accent: "blue" }));
    expect(useStore.getState().settings).toMatchObject({ accent: "blue" });
  });

  it("asks Rust to close the window on Escape", async () => {
    await renderSettings();
    await userEvent.keyboard("{Escape}");
    expect(mocked.runCommand).toHaveBeenCalledWith("window:close");
  });

  it("does not run the Daybook window's keys", async () => {
    await renderSettings();
    await userEvent.keyboard("{Meta>}{Control>}i{/Control}{/Meta}");
    expect(useStore.getState().uiState.inspectorHidden).toBe(false);
  });

  it("shows an unhandled rejection as an error toast", async () => {
    await renderSettings();
    const event = new Event("unhandledrejection") as Event & { reason: unknown };
    event.reason = { kind: "io", message: "Vault went away", code: null };
    act(() => void window.dispatchEvent(event));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Something went wrong.*Vault went away/);
  });

  it("shows a rebinding announced by keybindings_changed on the Shortcuts page", async () => {
    await renderSettings("?page=shortcuts");
    const recorder = () => screen.findByRole("button", { name: "Record shortcut for Toggle inspector" });
    expect(await recorder()).toHaveTextContent("⌃⌘I");
    await vi.waitFor(() => expect(events.listening("keybindings_changed")).toBeGreaterThan(0));
    events.emit("keybindings_changed", { "inspector.toggle": "Mod+Shift+J" });
    expect(await recorder()).toHaveTextContent("⇧⌘J");
  });
});
