/** The core settings pages. Modules register their own pages from their install function. */
import { BellRing, Bot, BookOpen, Briefcase, CalendarOff, FolderKanban, Info, Keyboard, Layers, Link2, ListChecks, ListOrdered, Music, NotebookPen, Palette, PanelLeft, Phone, Plug, Search, ShieldCheck, SlidersHorizontal, Stethoscope } from "lucide-react";
import { registerSettingsPage } from "../../registry/settingsPages";
import { ABOUT_ROWS, AboutPage } from "./AboutPage";
import { PRIVACY_ROWS, PrivacyPage } from "./PrivacyPage";
import { SETTINGS_ROWS } from "./searchRows";
import { AbsencesPage } from "./AbsencesPage";
import { AppearancePage } from "./AppearancePage";
import { AutomationPage } from "./AutomationPage";
import { CallsPage } from "./CallsPage";
import { ConnectionsPage } from "./ConnectionsPage";
import { ContextsPage } from "./ContextsPage";
import { DailyNotePage } from "./DailyNotePage";
import { DiagnosticsPage } from "./DiagnosticsPage";
import { GeneralPage } from "./GeneralPage";
import { JournalPage } from "./JournalPage";
import { LinksPage } from "./LinksPage";
import { MusicPage } from "./MusicPage";
import { ProjectsPage } from "./ProjectsPage";
import { RailPage } from "./RailPage";
import { RemindersPage } from "./RemindersPage";
import { RoutinesPage } from "./RoutinesPage";
import { SearchPage } from "./SearchPage";
import { ShortcutsPage } from "./ShortcutsPage";
import { ToolOrderPage } from "./ToolOrderPage";
import { WorkdayPage } from "./WorkdayPage";

/** Ids and order match Rust's `window::settings::PAGES`, which `settings:<page>` and the palette read; Rust's `SECTIONS`
 *  are ids of groups these pages anchor, and its `RENAMED` maps former page ids to these. */
export function registerCoreSettingsPages() {
  registerSettingsPage({
    id: "connections",
    rows: SETTINGS_ROWS["connections"],
    group: "Setup",
    label: "Connections",
    icon: Plug,
    order: 0,
    intro: (
      <>
        What Daybook works with: your <strong>Obsidian vault</strong>, your <strong>calendar</strong>, <strong>Slack</strong>, Jira and <strong>TimeTracker</strong>.
      </>
    ),
    Body: ConnectionsPage,
  });
  registerSettingsPage({ id: "contexts", rows: SETTINGS_ROWS["contexts"], group: "Setup", label: "Contexts", icon: Layers, order: 10, intro: "Each context turns features on and off, has its colour and work hours, and can become current by itself when they start.", Body: ContextsPage });
  registerSettingsPage({ id: "projects", rows: SETTINGS_ROWS["projects"], group: "Setup", label: "Projects", icon: FolderKanban, order: 20, intro: "What you work on: offered for meetings and the Projects tool in the contexts you pick.", Body: ProjectsPage });
  registerSettingsPage({ id: "daily-note", rows: SETTINGS_ROWS["daily-note"], group: "Obsidian", label: "Daily Note", icon: NotebookPen, order: 0, intro: "Where Daybook writes into today's note. Sections are created in this order when Daybook first writes to them; your template only needs the title and the notes heading.", Body: DailyNotePage });
  registerSettingsPage({ id: "routines", rows: SETTINGS_ROWS["routines"], group: "Obsidian", label: "Routines", icon: ListChecks, order: 5, intro: "Checklists you come back to during the day. Opening one adds its items to today's note's plan section; ticking one writes [x].", Body: RoutinesPage });
  registerSettingsPage({ id: "journal", rows: SETTINGS_ROWS["journal"], group: "Obsidian", label: "Journal", icon: BookOpen, order: 10, intro: "The journal's question groups. Each group is a callout in today's note's Journal section; only answered questions are written.", Body: JournalPage });
  registerSettingsPage({
    id: "search",
    rows: SETTINGS_ROWS["search"],
    group: "Obsidian",
    label: "Search",
    icon: Search,
    order: 15,
    intro: (
      <>
        Search finds notes in your <strong>Obsidian vault</strong> and previews them; Enter opens the note in Obsidian.
      </>
    ),
    Body: SearchPage,
  });
  registerSettingsPage({ id: "workday", rows: SETTINGS_ROWS["workday"], group: "Your Day", label: "Workday", icon: Briefcase, order: 0, Body: WorkdayPage });
  registerSettingsPage({ id: "calls", rows: SETTINGS_ROWS["calls"], group: "Your Day", label: "Calls", icon: Phone, order: 10, Body: CallsPage });
  registerSettingsPage({ id: "absences", rows: SETTINGS_ROWS["absences"], group: "Your Day", label: "Absences", icon: CalendarOff, order: 20, Body: AbsencesPage });
  registerSettingsPage({ id: "reminders", rows: SETTINGS_ROWS["reminders"], group: "Your Day", label: "Reminders", icon: BellRing, order: 30, intro: "The top of the Daybook window shows one reminder: the first rule in this list that applies now.", Body: RemindersPage });
  registerSettingsPage({
    id: "links",
    rows: SETTINGS_ROWS["links"],
    group: "Tools",
    label: "Links",
    icon: Link2,
    order: 20,
    intro: (
      <>
        A link is a vault path (opens in <strong>Obsidian</strong>) or a URL. It can show always, only in some contexts, on some days and times, or around{" "}
        <strong>calendar events</strong> with a matching title.
      </>
    ),
    Body: LinksPage,
  });
  registerSettingsPage({
    id: "music",
    rows: SETTINGS_ROWS["music"],
    group: "Tools",
    label: "Music",
    icon: Music,
    order: 30,
    intro: (
      <>
        What Daybook can play in <strong>Apple Music</strong>: pick it from the rail, the menu bar or the overlay. Daybook can also turn the music down or pause it
        for <strong>calls</strong> and <strong>breaks</strong>.
      </>
    ),
    Body: MusicPage,
  });
  registerSettingsPage({ id: "tools", group: "Tools", label: "Tool Order", icon: ListOrdered, order: 0, intro: "Which tools the rail and the Daybook window show, and in which order; the menu-bar menu uses the same order.", Body: ToolOrderPage });
  registerSettingsPage({ id: "rail", rows: SETTINGS_ROWS["rail"], group: "Tools", label: "Rail", icon: PanelLeft, order: 10, Body: RailPage });
  registerSettingsPage({ id: "general", rows: SETTINGS_ROWS["general"], group: "System", label: "General", icon: SlidersHorizontal, order: 0, Body: GeneralPage });
  registerSettingsPage({ id: "appearance", rows: SETTINGS_ROWS["appearance"], group: "System", label: "Appearance", icon: Palette, order: 10, Body: AppearancePage });
  registerSettingsPage({ id: "shortcuts", group: "System", label: "Shortcuts", icon: Keyboard, order: 20, Body: ShortcutsPage });
  registerSettingsPage({ id: "automation", rows: SETTINGS_ROWS["automation"], group: "System", label: "Automation", icon: Bot, order: 30, intro: "Run Daybook's actions and commands from scripts: the daybook command, daybook:// links and a local HTTP API.", Body: AutomationPage });
  registerSettingsPage({
    id: "privacy",
    group: "System",
    label: "Privacy & Data",
    icon: ShieldCheck,
    order: 40,
    intro: "What Daybook keeps on this Mac and what it sends elsewhere. Nothing else leaves the Mac: no telemetry, no update checks.",
    rows: PRIVACY_ROWS,
    Body: PrivacyPage,
  });
  registerSettingsPage({ id: "diagnostics", group: "System", label: "Diagnostics", icon: Stethoscope, order: 50, intro: "Whether Daybook's connections, permissions and automation work.", Body: DiagnosticsPage });
  registerSettingsPage({ id: "about", group: "System", label: "About", icon: Info, order: 60, rows: ABOUT_ROWS, Body: AboutPage });
}
