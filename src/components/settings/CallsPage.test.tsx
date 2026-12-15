import { shownToasts } from "@burrow/ui";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../../test/apiMock")).createApiMock() }));

import { api, type AppRef, type CallsInfo, type Joining, type MeetingRule, type Settings } from "../../api";
import { resetStore } from "../../state/store";
import { settings } from "../../test/settings";
import { CallsPage } from "./CallsPage";

const mocked = vi.mocked(api, true);

const SLACK: AppRef = { app: "Slack", bundleId: "com.tinyspeck.slackmacgap" };
const DISCORD: AppRef = { app: "Discord", bundleId: "com.hnc.Discord" };
const MIC = "Only while it records from the microphone";

function customRule(patch: Partial<MeetingRule> = {}): MeetingRule {
  return { enabled: true, app: "Slack", bundleId: SLACK.bundleId, windowTitle: null, slack: { keepStatus: false, emoji: ":speech_balloon:", text: "Huddling", presence: "auto" }, ...patch };
}

const DEFAULT_INFO: CallsInfo = {
  detecting: true,
  active: null,
  accessibility: true,
  missing: [],
  error: null,
  builtIns: settings().meetings.rules.map((rule) => ({ rule, check: `Recognizes ${rule.app} calls.` })),
};

async function renderPage({ meetings = {}, joining = {}, info = {} }: { meetings?: Partial<Settings["meetings"]>; joining?: Partial<Joining>; info?: Partial<CallsInfo> } = {}) {
  const base = settings();
  const s = settings({ meetings: { ...base.meetings, ...meetings }, joining: { ...base.joining, ...joining } });
  mocked.callsInfo.mockResolvedValue({ ...DEFAULT_INFO, ...info });
  const set = vi.fn();
  render(<CallsPage s={s} set={set} commit={async () => null} />);
  await screen.findByRole("switch", { name: "Watch apps" });
  return { s, set };
}

const blockOf = (app: string) => within(screen.getByRole("switch", { name: `Recognize ${app} calls` }).closest(".lead-block") as HTMLElement);
const row = (label: string) => within(screen.getByText(label).closest(".settings-row") as HTMLElement);
const TITLES_BLOCKED = /apps with a window title can’t be recognized yet/;

describe("CallsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetStore({ settings: settings() });
    mocked.callsInfo.mockResolvedValue(DEFAULT_INFO);
    mocked.callsPickApp.mockResolvedValue(null);
    mocked.callsRequestAccess.mockResolvedValue(true);
  });

  it("opens with the Call detection and Joining a call groups", async () => {
    await renderPage();
    expect(screen.getByRole("heading", { name: "Call detection" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Joining a call" })).toBeInTheDocument();
  });

  describe("Watch apps", () => {
    it.each([true, false])("reflects detection %s and saves the flipped value", async (detection) => {
      const base = settings().meetings;
      const { set } = await renderPage({ meetings: { detection } });
      const toggle = screen.getByRole("switch", { name: "Watch apps" });
      expect(toggle).toHaveProperty("checked", detection);
      await userEvent.click(toggle);
      expect(set).toHaveBeenCalledWith({ meetings: { ...base, detection: !detection } });
    });

    it("hides the call state while detection is not running", async () => {
      await renderPage({ info: { detecting: false } });
      expect(screen.queryByRole("button", { name: "Check Now" })).not.toBeInTheDocument();
    });
  });

  describe("call state", () => {
    it("says No call when none is running", async () => {
      await renderPage();
      expect(await screen.findByText("No call")).toBeInTheDocument();
    });

    it("names the app, start and title of the active call", async () => {
      await renderPage({ info: { active: { app: "Zoom", title: "Weekly", since: "10:15" } } });
      expect(await screen.findByText("In a Zoom call since 10:15: Weekly")).toBeInTheDocument();
    });

    it("runs the meetings:check command from Check Now", async () => {
      await renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Check Now" }));
      expect(mocked.runCommand).toHaveBeenCalledWith("meetings:check");
    });

    it("shows the last error as the row's description", async () => {
      await renderPage({ info: { error: "Chrome did not answer" } });
      expect(await screen.findByText("Chrome did not answer")).toBeInTheDocument();
    });
  });

  describe("rule blocks", () => {
    it("titles a built-in rule 'During a [Name] call' with its check text and no app fields", async () => {
      await renderPage();
      const zoom = blockOf("Zoom");
      expect(zoom.getByText("During a")).toBeInTheDocument();
      expect(zoom.getByRole("textbox", { name: "Name" })).toHaveValue("Zoom");
      expect(zoom.getByText("Recognizes Zoom calls.")).toBeInTheDocument();
      expect(zoom.queryByText("macOS app")).not.toBeInTheDocument();
      expect(zoom.queryByRole("textbox", { name: "Window title" })).not.toBeInTheDocument();
    });

    it("titles a custom rule 'While [Name] is running' with its bundle id and window title", async () => {
      await renderPage({ meetings: { rules: [customRule({ windowTitle: "Huddle" })] } });
      const slack = blockOf("Slack");
      expect(slack.getByText("While")).toBeInTheDocument();
      expect(slack.getByText("is running")).toBeInTheDocument();
      expect(slack.getByText(SLACK.bundleId)).toBeInTheDocument();
      expect(slack.getByRole("textbox", { name: "Window title" })).toHaveValue("Huddle");
    });

    it("explains that only windows on the current Space count", async () => {
      await renderPage({ meetings: { rules: [customRule()] } });
      expect(blockOf("Slack").getByText("Only windows on the current Space count.")).toBeInTheDocument();
    });

    it("saves the flipped enabled state from the Recognize switch of that rule only", async () => {
      const { s, set } = await renderPage();
      await userEvent.click(screen.getByRole("switch", { name: "Recognize Teams calls" }));
      expect(set).toHaveBeenCalledWith({ meetings: { ...s.meetings, rules: s.meetings.rules.map((r) => (r.app === "Teams" ? { ...r, enabled: false } : r)) } });
    });

    it("saves a trimmed name", async () => {
      const { s, set } = await renderPage();
      const name = blockOf("Zoom").getByRole("textbox", { name: "Name" });
      await userEvent.clear(name);
      await userEvent.type(name, "  Zoom Work  {Enter}");
      expect(set).toHaveBeenCalledWith({ meetings: { ...s.meetings, rules: s.meetings.rules.map((r) => (r.app === "Zoom" ? { ...r, app: "Zoom Work" } : r)) } });
    });

    it("saves the Slack status shown during a call on that rule only", async () => {
      const { s, set } = await renderPage();
      const teams = blockOf("Teams");
      await userEvent.click(teams.getByRole("button", { name: "Edit Slack status" }));
      const text = teams.getByRole("textbox", { name: "Status text" });
      await userEvent.clear(text);
      await userEvent.type(text, "Calling{Enter}");
      expect(set).toHaveBeenLastCalledWith({
        meetings: { ...s.meetings, rules: s.meetings.rules.map((r) => (r.app === "Teams" ? { ...r, slack: { ...r.slack, text: "Calling" } } : r)) },
      });
    });

    it("replaces the bundle id with the app chosen by Choose…", async () => {
      mocked.callsPickApp.mockResolvedValue(DISCORD);
      const { set } = await renderPage({ meetings: { rules: [customRule()] } });
      await userEvent.click(blockOf("Slack").getByRole("button", { name: "Choose…" }));
      await vi.waitFor(() => expect(set).toHaveBeenCalled());
      expect(set.mock.lastCall![0].meetings.rules).toEqual([customRule({ bundleId: DISCORD.bundleId })]);
    });

    it("saves the window title, and null when it is emptied", async () => {
      const { set } = await renderPage({ meetings: { rules: [customRule({ windowTitle: "Huddle" })] } });
      const field = blockOf("Slack").getByRole("textbox", { name: "Window title" });
      await userEvent.clear(field);
      await userEvent.tab();
      expect(set.mock.lastCall![0].meetings.rules).toEqual([customRule({ windowTitle: null })]);

      await userEvent.type(field, "  Standup ");
      await userEvent.tab();
      expect(set.mock.lastCall![0].meetings.rules).toEqual([customRule({ windowTitle: "Standup" })]);
    });

    it("moves a rule down and up", async () => {
      const { s, set } = await renderPage();
      const [zoom, teams, meet] = s.meetings.rules;
      await userEvent.click(blockOf("Zoom").getByRole("button", { name: "Move Down" }));
      expect(set.mock.lastCall![0].meetings.rules).toEqual([teams, zoom, meet]);
      await userEvent.click(blockOf("Meet").getByRole("button", { name: "Move Up" }));
      expect(set.mock.lastCall![0].meetings.rules).toEqual([zoom, meet, teams]);
    });

    it("removes a rule with Remove App", async () => {
      const { s, set } = await renderPage();
      await userEvent.click(blockOf("Teams").getByRole("button", { name: "Remove App" }));
      expect(set.mock.lastCall![0].meetings.rules).toEqual(s.meetings.rules.filter((r) => r.app !== "Teams"));
    });
  });

  describe("a rule's unsaved name", () => {
    function Stateful() {
      const [s, setS] = useState(settings());
      return <CallsPage s={s} set={(patch) => setS((current) => ({ ...current, ...patch }))} commit={async () => null} />;
    }

    it("stays with its rule when the rule above is removed", async () => {
      render(<Stateful />);
      await screen.findByRole("switch", { name: "Watch apps" });
      await userEvent.type(blockOf("Teams").getByRole("textbox", { name: "Name" }), "X");
      fireEvent.click(blockOf("Zoom").getByRole("button", { name: "Remove App" }));
      expect(screen.queryByRole("switch", { name: "Recognize Zoom calls" })).not.toBeInTheDocument();
      expect(blockOf("Teams").getByRole("textbox", { name: "Name" })).toHaveValue("TeamsX");
      expect(blockOf("Meet").getByRole("textbox", { name: "Name" })).toHaveValue("Meet");
    });
  });

  describe("microphone", () => {
    it("offers the checkbox only on custom rules", async () => {
      await renderPage({ meetings: { rules: [...settings().meetings.rules, customRule()] } });
      expect(blockOf("Slack").getByRole("checkbox", { name: MIC })).not.toBeChecked();
      expect(blockOf("Zoom").queryByRole("checkbox", { name: MIC })).not.toBeInTheDocument();
    });

    it("saves needsMicrophone true on that rule only", async () => {
      const other = customRule({ app: "Discord", bundleId: DISCORD.bundleId });
      const { set } = await renderPage({ meetings: { rules: [customRule(), other] } });
      await userEvent.click(blockOf("Slack").getByRole("checkbox", { name: MIC }));
      expect(set.mock.lastCall![0].meetings.rules).toEqual([customRule({ needsMicrophone: true }), other]);
    });

    it("saves needsMicrophone false when the checkbox is cleared", async () => {
      const other = customRule({ app: "Discord", bundleId: DISCORD.bundleId, needsMicrophone: true });
      const { set } = await renderPage({ meetings: { rules: [customRule({ needsMicrophone: true }), other] } });
      expect(blockOf("Slack").getByRole("checkbox", { name: MIC })).toBeChecked();
      await userEvent.click(blockOf("Slack").getByRole("checkbox", { name: MIC }));
      expect(set.mock.lastCall![0].meetings.rules).toEqual([customRule({ needsMicrophone: false }), other]);
    });
  });

  describe("adding apps", () => {
    it("offers only the built-ins missing from the rules and appends the chosen one", async () => {
      const { s, set } = await renderPage({ meetings: { rules: settings().meetings.rules.filter((r) => r.app !== "Teams") } });
      expect(screen.queryByRole("button", { name: "Add Zoom" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Add Meet" })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Add Teams" }));
      expect(set.mock.lastCall![0].meetings.rules).toEqual([...s.meetings.rules, settings().meetings.rules.find((r) => r.app === "Teams")]);
    });

    it("offers no built-in to add when all are present", async () => {
      await renderPage();
      expect(screen.queryByRole("button", { name: /^Add (Zoom|Teams|Meet)$/ })).not.toBeInTheDocument();
    });

    it("appends an enabled rule for the picked app from Add Other App…", async () => {
      mocked.callsPickApp.mockResolvedValue(SLACK);
      const { s, set } = await renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Add Other App…" }));
      await vi.waitFor(() => expect(set).toHaveBeenCalled());
      const rules = set.mock.lastCall![0].meetings.rules;
      expect(rules).toHaveLength(s.meetings.rules.length + 1);
      expect(rules.at(-1)).toMatchObject({ enabled: true, app: "Slack", bundleId: SLACK.bundleId, windowTitle: null, slack: { text: "In a Slack call" } });
    });

    it("changes nothing when the pick is cancelled", async () => {
      const { set } = await renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Add Other App…" }));
      await vi.waitFor(() => expect(mocked.callsPickApp).toHaveBeenCalled());
      expect(set).not.toHaveBeenCalled();
    });

    it("changes nothing and shows an error toast when the pick fails", async () => {
      mocked.callsPickApp.mockRejectedValue({ kind: "io", message: "Panel failed", code: null });
      const { set } = await renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Add Other App…" }));
      await vi.waitFor(() => expect(shownToasts()[0]?.message).toContain("Couldn't use this app"));
      expect(set).not.toHaveBeenCalled();
    });
  });

  describe("Accessibility", () => {
    it("shows Allowed when Accessibility is granted", async () => {
      await renderPage();
      expect(screen.getByText("Allowed")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Allow Access…" })).not.toBeInTheDocument();
    });

    it("requests Accessibility from Allow Access… when it is missing", async () => {
      await renderPage({ info: { accessibility: false } });
      await userEvent.click(screen.getByRole("button", { name: "Allow Access…" }));
      expect(mocked.callsRequestAccess).toHaveBeenCalledWith("accessibility");
    });

    it("warns that window titles can't be recognized when an enabled custom rule lacks access", async () => {
      await renderPage({ meetings: { rules: [customRule()] }, info: { accessibility: false } });
      expect(screen.getByText(TITLES_BLOCKED)).toBeInTheDocument();
    });

    it.each([
      ["only built-in rules exist", { accessibility: false }, undefined],
      ["the custom rule is disabled", { accessibility: false }, [customRule({ enabled: false })]],
      ["Accessibility is allowed", { accessibility: true }, [customRule()]],
    ] as const)("shows no warning when %s", async (_, info, rules) => {
      await renderPage({ meetings: rules ? { rules: [...rules] } : {}, info });
      expect(screen.queryByText(TITLES_BLOCKED)).not.toBeInTheDocument();
    });

    it("offers Open Privacy Settings when Automation is missing", async () => {
      await renderPage({ info: { missing: ["automation"] } });
      await userEvent.click(screen.getByRole("button", { name: "Open Privacy Settings" }));
      expect(mocked.callsRequestAccess).toHaveBeenCalledWith("automation");
    });

    it("hides Open Privacy Settings when nothing is missing", async () => {
      await renderPage();
      expect(screen.queryByRole("button", { name: "Open Privacy Settings" })).not.toBeInTheDocument();
    });

    it("shows an error toast when the request fails", async () => {
      mocked.callsRequestAccess.mockRejectedValue({ kind: "io", message: "No prompt", code: null });
      await renderPage({ info: { missing: ["automation"] } });
      await userEvent.click(screen.getByRole("button", { name: "Open Privacy Settings" }));
      await vi.waitFor(() => expect(shownToasts()[0]?.message).toContain("Couldn't ask for access"));
    });
  });

  describe("Joining a call", () => {
    const camo: AppRef = { app: "Camo", bundleId: "com.reincubate.macos.cam" };

    it("lists the Start first apps and removes one", async () => {
      const { set } = await renderPage({ joining: { startFirst: [camo, SLACK] } });
      const list = within(screen.getByRole("list", { name: "Start first" }));
      expect(list.getByText("Camo")).toBeInTheDocument();
      await userEvent.click(list.getByRole("button", { name: "Remove Camo" }));
      expect(set.mock.lastCall![0].joining.startFirst).toEqual([SLACK]);
    });

    it("adds a picked app to Start first", async () => {
      mocked.callsPickApp.mockResolvedValue(SLACK);
      const { set } = await renderPage({ joining: { startFirst: [camo] } });
      await userEvent.click(screen.getByRole("button", { name: "Add App…" }));
      await vi.waitFor(() => expect(set).toHaveBeenCalled());
      expect(set.mock.lastCall![0].joining.startFirst).toEqual([camo, SLACK]);
    });

    it("does not add an app that is already in Start first", async () => {
      mocked.callsPickApp.mockResolvedValue(camo);
      const { set } = await renderPage({ joining: { startFirst: [camo] } });
      await userEvent.click(screen.getByRole("button", { name: "Add App…" }));
      await vi.waitFor(() => expect(mocked.callsPickApp).toHaveBeenCalled());
      expect(set).not.toHaveBeenCalled();
    });

    it("shows the chosen app or Default per service", async () => {
      await renderPage({ joining: { openWith: { Zoom: null, Teams: SLACK, Meet: { app: "Google Meet", bundleId: "x" } } } });
      expect(row("Open Zoom in").getByText("Default")).toBeInTheDocument();
      expect(row("Open Teams in").getByText("Slack")).toBeInTheDocument();
      expect(row("Open Google Meet in").getByText("Google Meet")).toBeInTheDocument();
      expect(row("Open Zoom in").queryByRole("button", { name: "Use Default" })).not.toBeInTheDocument();
    });

    it("sets a service back to the default", async () => {
      const { s, set } = await renderPage({ joining: { openWith: { Zoom: null, Teams: SLACK, Meet: null } } });
      await userEvent.click(row("Open Teams in").getByRole("button", { name: "Use Default" }));
      expect(set).toHaveBeenCalledWith({ joining: { ...s.joining, openWith: { Zoom: null, Teams: null, Meet: null } } });
    });

    it.each(["Meet", "Zoom", "Teams"] as const)("sets the app for %s from Choose…", async (service) => {
      mocked.callsPickApp.mockResolvedValue(SLACK);
      const { set } = await renderPage({ joining: { openWith: { Zoom: null, Teams: null, Meet: null } } });
      await userEvent.click(screen.getByRole("button", { name: `Choose the app for ${service}` }));
      await vi.waitFor(() => expect(set).toHaveBeenCalled());
      expect(set.mock.lastCall![0].joining.openWith).toEqual({ Zoom: null, Teams: null, Meet: null, [service]: SLACK });
    });

    it("leaves the settings alone when the pick fails", async () => {
      mocked.callsPickApp.mockRejectedValue({ kind: "io", message: "Panel failed", code: null });
      const { set } = await renderPage();
      await userEvent.click(screen.getByRole("button", { name: "Choose the app for Zoom" }));
      await vi.waitFor(() => expect(shownToasts()[0]?.message).toContain("Couldn't use this app"));
      expect(set).not.toHaveBeenCalled();
    });
  });
});
