import type { ShortcutEdit } from "@burrow/ui";
import { createEventHub, mockApi, type MockedApi } from "@burrow/ui/testing";
import type { api as realApi } from "../api";
// Must not import the store or "../api" at runtime: they would load the real api module while it is being mocked.
import {
  EMPTY_UI_STATE,
  type ContextChanged,
  type Keybindings,
  type LaunchEvent,
  type LinkQuestion,
  type MusicState,
  type NoteChanged,
  type NoteSectionRef,
  type PanelSession,
  type QuickNotePresentation,
  type QuickNoteSaved,
  type RailModel,
  type RailPoint,
  type RailShown,
  type RailTipContent,
  type RemoteEvent,
  type Settings,
  type StageActRequest,
  type StatusChanged,
  type TimerChanged,
  type TimeTrackerDay,
  type UiState,
} from "../api/types";
import { settings } from "./settings";

/** The payload of every event Rust pushes, by event name; `void` for an event without one. */
export interface EventPayloads {
  launch: LaunchEvent;
  window_opened: void;
  open_settings: string;
  settings_find: void;
  link_question: LinkQuestion;
  toggle_inspector: void;
  context_changed: ContextChanged;
  status_changed: StatusChanged;
  calendar_changed: void;
  call_changed: void;
  music_changed: MusicState;
  slack_changed: void;
  timer_changed: TimerChanged;
  activity_changed: void;
  show_activity_tab: void;
  settings_changed: Settings;
  keybindings_changed: Keybindings;
  note_changed: NoteChanged;
  routines_changed: void;
  panel_session: PanelSession | null;
  quick_note_target: void;
  quick_note_presentation: QuickNotePresentation;
  rail_model: RailModel;
  rail_shown: RailShown;
  rail_pointer: RailPoint | null;
  rail_tip_content: RailTipContent;
  rail_tip_placed: number;
  rail_tip_hidden: void;
  rail_tip_pointer: RailPoint | null;
  "stage:collect": string;
  "stage:act": StageActRequest;
  remote: RemoteEvent;
}

/** Rust's events for tests: every `onX` of the mocked `api` subscribes here, `events.emit(name, payload)` fires it. */
export const events = createEventHub<EventPayloads>();

const CLOSED_MUSIC: MusicState = { entries: [], player: "closed", track: null, volume: null, entry: null };
const EMPTY_LINKS = { now: [], more: [], context: null, project: null };

/** An `api` where every call resolves to a valid default; override per test with mockResolvedValue. */
export function createApiMock(): MockedApi<typeof realApi> {
  // Patches pile up on whatever `getSettings` resolves to, as Rust merges them into the stored settings.
  let saved: Partial<Settings> = {};
  const mock: MockedApi<typeof realApi> = mockApi<typeof realApi>({
    getSettings: async () => settings(),
    updateSettings: async (patch: Partial<Settings>) => {
      saved = { ...saved, ...patch };
      return { ...(await mock.getSettings()), ...saved };
    },
    getKeybindings: async () => ({}),
    keybindingEdit: async (_edit: ShortcutEdit) => ({}),
    getUiState: async () => EMPTY_UI_STATE,
    setUiState: async (ui: UiState) => ui,
    autostartSet: async (enabled: boolean) => enabled,
    autostartStatus: async () => false,
    openLogFolder: async () => undefined,
    runCommand: async () => undefined,
    diagnosticsGet: async () => ({ groups: [] }),
    aboutInfo: async () => ({
      name: "Daybook",
      version: "1.2.3",
      configDir: "/Users/example/Library/Application Support/com.example.daybook",
      logDir: "/Users/example/Library/Logs/com.example.daybook",
      keychainService: "com.example.daybook",
      keychainAccounts: ["slack-token", "api-token"],
      hosts: [
        { host: "chat.example.com", sends: "Your status text and the channel names you pick." },
        { host: "music.example.com", sends: "The artist names you search for." },
      ],
    }),
    contextState: async () => ({ contexts: [], current: null }),
    paletteQuery: async () => ({ prefix: null, prefixes: [], groups: [] }),
    paletteRun: async () => undefined,
    shortcutsPause: async () => undefined,
    openUrl: async () => undefined,
    logError: async () => undefined,
    usageRecord: async () => undefined,
    launchListen: async () => undefined,
    remoteReply: async () => undefined,
    chooseFolder: async () => null,
    dailyNoteOpen: async () => undefined,
    todoOpen: async () => undefined,
    todoComplete: async () => undefined,
    shortcutOverview: async () => ({ registered: true, global: [], menu: [] }),
    hubView: async () => ({
      day: "2026-10-24",
      isToday: true,
      weekday: "Saturday",
      date: "24 October 2026",
      title: "Good morning",
      previousDay: null,
      nextDay: null,
      tools: [],
      status: null,
      slack: null,
      reminder: null,
      focus: null,
      journal: [],
      routines: [],
      notes: [],
      focusShortcut: null,
      settingsShortcut: "cmd+,",
      notesShortcut: null,
      todos: [],
      events: { timeline: { hours: [], workHours: null, fullDay: [], blocks: [], now: null }, rows: [] },
      timetracker: { command: "timetracker:show", label: "Open in TimeTracker" },
      activityTab: false,
    }),
    calendarInfo: async () => ({ access: "full-access", calendars: [] }),
    calendarRequestAccess: async () => "full-access",
    calendarJoin: async () => undefined,
    callsInfo: async () => ({
      detecting: true,
      active: null,
      accessibility: true,
      missing: [],
      error: null,
      builtIns: settings().meetings.rules.map((rule) => ({ rule, check: `Recognizes ${rule.app} calls.` })),
    }),
    callsRequestAccess: async () => true,
    callsPickApp: async () => null,
    slackInfo: async () => ({ connected: false, identity: null }),
    slackConnect: async () => ({ team: "Acme", user: "pat" }),
    slackTest: async () => ({ team: "Acme", user: "pat" }),
    slackDisconnect: async () => undefined,
    linkAnswer: async () => undefined,
    automationInfo: async () => ({
      cli: { path: "/Users/pat/.local/bin/daybook", linked: true },
      api: { running: false, error: null, port: 27180 },
      token: "secret-token",
      baseUrl: "http://127.0.0.1:27180/v1",
      stageFile: null,
      lastPresenterRequest: null,
      registerCommand: "stage register http://127.0.0.1:27180/v1/stage --token secret-token",
      examples: [
        'curl -s -H "Authorization: Bearer <token>" http://127.0.0.1:27180/v1/state',
        'curl -s -H "Authorization: Bearer <token>" -d status=break -d note=Lunch http://127.0.0.1:27180/v1/status',
      ],
    }),
    automationNewToken: async () => "new-token",
    stageRevealFile: async () => undefined,
    stageAnchors: async () => undefined,
    stageDone: async () => undefined,
    statusSet: async () => undefined,
    focusInfo: async () => ({ body: "", projects: [], slack: "none", channel: "" }),
    focusSave: async () => undefined,
    focusSend: async () => undefined,
    journalInfo: async () => ({ groups: [], noteExists: true }),
    journalSave: async () => undefined,
    routineViewToday: async () => ({ id: "morning", name: "Morning", steps: [] }),
    routineStep: async () => undefined,
    routineOpenLink: async () => undefined,
    panelKeepOpen: async () => undefined,
    vaultInfo: async () => ({ dailyNotes: null, todayNote: null, todayNoteExists: false, obsidianCli: null }),
    quickNotesList: async () => ({ rows: [], hasTopics: false, notesHeading: "## Notes" }),
    quickNotesOpen: async () => undefined,
    quickNoteGet: async () => null,
    quickNoteSave: async (topic: NoteSectionRef, newTitle: string, body: string): Promise<QuickNoteSaved> => ({
      kind: "saved",
      topic: { ...topic, title: newTitle },
      body,
      nested: false,
    }),
    quickNotesClose: async () => undefined,
    quickNotesPresentation: async () => ({ presenting: false }),
    searchQuery: async () => ({ results: [], terms: [], scopes: [], indexing: false, notes: 0 }),
    searchScopes: async () => ({ names: ["all"], problems: [] }),
    searchNote: async (path: string) => ({ path, name: path, folder: "", markdown: "" }),
    searchAsset: async () => "data:image/png;base64,",
    searchOpen: async () => undefined,
    searchLink: async () => "[[Note]]",
    searchOpenUrl: async () => undefined,
    linksView: async () => EMPTY_LINKS,
    linksCheck: async () => ({ target: null, problem: null, title: "", url: false, existing: null }),
    linksAdd: async () => ({ view: EMPTY_LINKS, index: 0 }),
    linksReplace: async () => ({ view: EMPTY_LINKS, index: 0 }),
    linksRemove: async () => ({ view: EMPTY_LINKS, index: null }),
    linksRestore: async () => ({ view: EMPTY_LINKS, index: 0 }),
    linksMove: async () => ({ view: EMPTY_LINKS, index: 0 }),
    projectsView: async () => [],
    jiraOpen: async () => "QRS-6805",
    jiraSuggestions: async () => [],
    launcherProjects: async () => ({ found: true, projects: [], error: null }),
    timetrackerInfo: async () => ({ path: "/Users/pat/.local/bin/timetracker", defaultPath: "~/.local/bin/timetracker", state: "available", version: "0.1.0" }),
    timetrackerProjects: async () => ({ state: "available", projects: [] }),
    timetrackerTimer: async () => ({ tt: "available", timer: null }),
    timetrackerDay: async (day: string): Promise<TimeTrackerDay> => ({
      state: "available",
      activity: { day, isToday: true, cards: [], total: "0m", totalMs: 0, empty: "Nothing recorded yet", running: false },
    }),
    timetrackerFocus: async () => undefined,
    activitySuggestions: async () => [],
    activitySubmit: async () => undefined,
    musicState: async () => CLOSED_MUSIC,
    musicPlay: async () => CLOSED_MUSIC,
    musicToggle: async () => CLOSED_MUSIC,
    musicVolume: async () => CLOSED_MUSIC,
    musicPlaylists: async () => [],
    musicFindArtists: async () => ({ storefront: "us", artists: [] }),
    panelClose: async () => undefined,
    panelSession: async () => null,
    panelReady: async () => undefined,
    panelPainted: async () => undefined,
    panelSetHeight: async () => undefined,
    railModel: async () => ({ buttons: [], status: null, settings: settings().rail }),
    railShownState: async () => ({ visible: true, side: "right", sticky: false }),
    railSetHeight: async () => undefined,
    railShowTip: async () => undefined,
    railHideTip: async () => undefined,
    railContextMenu: async () => undefined,
    railTipRendered: async () => undefined,
    railTipRun: async () => undefined,
    onRailModel: events.on("rail_model"),
    onRailShown: events.on("rail_shown"),
    onRailPointer: events.on("rail_pointer"),
    onRailTipContent: events.on("rail_tip_content"),
    onRailTipPlaced: events.on("rail_tip_placed"),
    onRailTipHidden: events.on("rail_tip_hidden"),
    onRailTipPointer: events.on("rail_tip_pointer"),
    onPanelSession: events.on("panel_session"),
    onLaunch: events.on("launch"),
    onWindowOpened: events.on("window_opened"),
    onOpenSettings: events.on("open_settings"),
    onSettingsFind: events.on("settings_find"),
    onRemote: events.on("remote"),
    onSettingsChanged: events.on("settings_changed"),
    onContextChanged: events.on("context_changed"),
    onNoteChanged: events.on("note_changed"),
    onRoutinesChanged: events.on("routines_changed"),
    onQuickNoteTarget: events.on("quick_note_target"),
    onQuickNotePresentation: events.on("quick_note_presentation"),
    onStatusChanged: events.on("status_changed"),
    onCalendarChanged: events.on("calendar_changed"),
    onCallChanged: events.on("call_changed"),
    onSlackChanged: events.on("slack_changed"),
    onTimerChanged: events.on("timer_changed"),
    onActivityChanged: events.on("activity_changed"),
    onMusicChanged: events.on("music_changed"),
    onToggleInspector: events.on("toggle_inspector"),
    onShowActivityTab: events.on("show_activity_tab"),
    onLinkQuestion: events.on("link_question"),
    onKeybindingsChanged: events.on("keybindings_changed"),
    onStageCollect: events.on("stage:collect"),
    onStageAct: events.on("stage:act"),
  });
  return mock;
}
