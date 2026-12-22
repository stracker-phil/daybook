# Frontend

`src/` holds a React 19 + TypeScript app, bundled by Vite. State lives in one zustand store. The frontend
renders and forwards intent; [Rust owns the logic](architecture.md#design-rules).

## Boot

1. `index.html` loads `main.tsx`.
2. `main.tsx` calls `installModules("main")` (`src/modules.ts`) before the first render:
   `registerCoreSettingsPages()` (`components/settings/pages.tsx`), then `installCommands()` (the core scopes,
   then the page commands).
3. `applyEntryLook()` (`lib/theme.ts`, Burrow's `applyRememberedAppearance`) paints the look the last window remembered, else the
   defaults (light mode Default, dark mode Dark, System accent), so the first paint has colors before settings load.
4. `installStageHooks("hub")` ([stage.md](stage.md)), then Burrow's `installNativeMenuGuard()`: a
   right-click that no app menu handled shows nothing, so the WebView's Reload and Inspect Element never appear;
   text fields keep Cut, Copy and Paste.
5. `main.tsx` assigns the store to `window.daybook` only when `import.meta.env.VITE_DEV_HOOKS` is `"1"` (the
   debug bundle of `bun run build:app`, driven by `scripts/dev/js.sh`), then renders `<App/>` in Burrow's
   `WindowRoot`: the crash screen, the hosts of menus, questions, prompts, toasts and tooltips, uncaught errors
   reported, the WebView's own menu kept shut and the page dimmed while the window isn't key. Settings, the
   panel and the quick-notes editor mount it the same way. A crash goes to the log (`lib/windowErrors.ts`
   `logError`), and the crash screen's Open Log Folder runs `api.openLogFolder`. The Daybook window and Settings
   report what nothing caught as an error toast (`reportUncaught`); the panel and the quick-notes editor only log
   it as `<window>: uncaught error (<kind>)` (`logUncaught`). The rail and its tooltip are never key, so they
   mount `components/RailWindowRoot.tsx` instead: the crash screen and `logUncaught`, no hosts
   ([ux.md](ux.md#tooltips)), no dimming.
6. `App.tsx` imports the stylesheets (`styles/index.ts`) and runs `useBackendEvents()` and
   `useLaunchRequests()` once:
   1. `useLaunchRequests` is Burrow's `useLaunchEvents`: it subscribes to `onLaunch`, then `loadSettings()`
      loads settings and keybindings, `installCommands()` runs again to apply the user's bindings, and only
      then `api.launchListen()` tells Rust the page listens, so the held launch events arrive in order, none
      twice: `error` shows an error toast (Rust logged it), `notice` an info toast; `activate` is Rust's and
      needs nothing from the page. A failed subscription or `launchListen` toasts "Launch request failed".
      `loadUiState()` loads the window layout. `api.shortcutOverview` gives the app menu's keys to Burrow's
      `setMenuKeys` once, so a `data-command` tooltip names them (`Settings (⌘,)`).
   2. `loadHub()` loads the Daybook window's view model, again every minute and on `settings_changed`,
      `context_changed`, `status_changed`, `note_changed`, `calendar_changed`, `call_changed`, `slack_changed`,
      `timer_changed`, `music_changed` and `window_opened`. A hidden window loads nothing and catches up when
      it shows again (Burrow's `isDocumentVisible` and `onShown`); `useActivityDay` and Settings → Automation's
      poll skip their ticks the same way.
   3. It subscribes to `launch` (drain again), `remote` (to `answerRemote`), `settings_changed`,
      `keybindings_changed` (`applyKeybindings`), `toggle_inspector` (Burrow's `runPageCommand("inspector.toggle")`, which waits while a sheet or popover is open, as its key does) and `show_activity_tab`
      (`showActivityTab`).
   4. It routes the window's keys to the page commands with Burrow's `installPageKeys`.
7. `useLook(lookOf(settings))` (Burrow's `useLook`; `lookOf` in `lib/theme.ts`) applies the appearance whenever the settings or the OS appearance change;
   `useContextColor()` (`lib/useContextColor.ts`) puts the current context's colour on the root, as Settings
   and the overlay do ([ux.md](ux.md#contexts)).
8. `WindowRoot` keeps `data-window-blurred` on `<html>` while the window isn't key;
   `shell.css` dims titles, toolbar buttons and the sidebar to 40% and turns accent fills grey then, as Glaze
   does.

```
App
├─ .app
│  └─ Workspace     (.workspace grid; .no-sidebar, .no-inspector from uiState)
│     ├─ Sidebar    the day (weekday, date, ‹ ›), the tool rows (the status with its dot and time), the Settings gear (not rendered while hidden)
│     ├─ main       Board: the toolbar with the greeting, the board's column, the inspector toggle (fixed, lower right)
│     └─ Inspector  the right column: the Todos toolbar (not rendered while hidden)
├─ ShortcutsHost    Burrow's ShortcutsDialog while `?` has it open
├─ ConfirmHost      Burrow's, for confirm()
└─ Toasts           Burrow's
```

The Settings window is a page of its own, `src/windows/settings/` (a Vite input like the overlay):
`main.tsx` runs `installModules("settings")` and the same look and guards, then `SettingsApp` loads the
settings, follows `settings_changed` and `keybindings_changed`, shows the page from `?page=` and then from
`open_settings`, routes its keys with `installPageKeys`, and renders `SettingsWindow` and Burrow's `Toasts`; its `main.tsx` mounts Burrow's `ConfirmHost`.

The links form is in `src/windows/panel/links/` (`LinkForm`, `LinkRuleRows`, `NoteSuggestions`, the pure `linkDraft.ts`); Settings → Links shares `src/lib/linkRules.ts`. The `links`, `projects` and `jira` overlay views are `LinksView`, `ProjectsView` (both on `ShortcutListView`) and `JiraView` (Burrow's `rankIndex` ranks its suggestions). The project card's Launcher projects are `LauncherProjectsField` (`useLauncherProjects`: the list from `api.launcherProjects`, renamed projects saved once per list).

The rail and its tooltip are pages of their own: `src/windows/rail/` (`RailApp`, `RailButton`, `useRailLayout`: the model, the shown state and the relayed pointer from Rust) and `src/windows/railtip/` (`RailTipApp`: one card, placed by Rust) ([windows.md](windows.md#the-rail)).

The `search` overlay view lives in `src/windows/panel/search/`: `SearchView` (field, chips, results, preview, keys), `useScopeChips` (the chip rules and `@` suggestions), `useResultActions` (open, copy link, the footer status), `ResultList`, `NotePreview` (react-markdown with remark-gfm; `#note=`, `#missing=` and `#asset=` hrefs from Rust) and `usePreviewHistory` (⌘[ and ⌘], on Burrow's `visit`, `stepBack` and `stepForward`) ([search.md](search.md#the-overlay)).

The quick-notes editor is one too, `src/windows/quicknotes/`: `QuickNotesApp` (title strip, editor, status
line; Esc saves and closes) over `useQuickNote` (loads the topic on `quick_note_target`, autosaves through
Burrow's `useAutosave` (with a maximum wait) with the loaded text as `base`, reloads on `note_changed` and focus only while nothing is
unsaved, and keeps a refused draft until "Load the note"), Burrow's `MarkdownEditor` (`@burrow/ui/markdown`:
CodeMirror 6 with ⌘B, ⌘I, ⌘L, a fresh editor per loaded text) with Daybook's colors (`look.ts` `HIGHLIGHT`). It has no store and
no toasts; errors go to the log.

`main` keeps its place in the tree when the sidebar or the inspector hides, so the board keeps its state.

## The Daybook window

Rust builds what the window shows (`hub_view`, [backend](backend.md#tauri-commands)); the page renders the
`HubView` of the `hub` slice. Its `tools` are the sidebar's rows in Settings → Tool Order order: `{ kind: "tool",
id, title, command, shortcut, accent, enabled }` or `{ kind: "separator" }`. Rust leaves out tools switched
off for the window, tools with nothing to offer and tools whose command no feature registered yet, and greys
a command that can't run now; `shortcut` is the global shortcut that works in this build, in Settings
notation. Each feature's step adds its part of the view model and the board section or inspector tab that
renders it.

The board (`hub/Board.tsx`) shows `TodayCard` (the reminder line; with an action it is a button that takes the
focus on mount and on `window_opened`, so ↵ runs it: a command through `runCommand`, a call through
`calendarJoin`; then `hub.focus`, the focus list as one button that runs `focus:open`, disabled on another day) and `Events` (the section title, the eye toggle `toggleHidePastEvents` saved as
`uiState.hidePastEvents`, `DayTimeline`, the rows). `Events` keeps the hovered key, so a row and its timeline block
highlight each other ([calendar.md](calendar.md#the-day-model)). `RoutinesRow` and `JournalRow` (`hub/ChipRows.tsx`)
follow: a chip per `hub.routines` routine or `hub.journal` group with its progress dots (a check once done),
running `routine:<id>` or `journal:open:<group>` today.

## Store

`state/store.ts`: one zustand store, `useStore`, assembled from slices. A `Slice<T>` has one `create(set, get)`
that returns its initial state and actions; `registerSlice(slice)` merges them into the live store and works
after creation, so a module can register its slice late. `resetStore(patch)` runs every registered slice's
`create` again and applies `patch`, for tests. The `Store` interface extends every slice's type; a module adds
its members with `declare module "../state/store" { interface Store { … } }`.

`state/requests.ts` builds Burrow's `createErrorReporting` with `toAppError` and `api.logError`: `fail(e, failure)`
(also `showError`) shows the error toast `<failure>: <reason>`, records the kind in the usage log and writes
`<failure> (<kind>)` to the log, never the message; `reportUncaught` does the same for what nothing caught.
`refusalOf` gives a field's own message from Rust's field error. `attempt(call, failure)` resolves to the value
or `null` after that toast, `succeeded(call, failure)` to whether the call went through;
`runBusCommand(id, failure)` runs a bus command and toasts `<failure>: <reason>` when it fails. The store
re-exports `fail`. Toasts and questions are Burrow's module state,
not the store's: `toast` and `confirm` from `@burrow/ui`.

| Slice | Holds |
|---|---|
| `settings` | `settings` (`null` until loaded), `keybindings`, `loadSettings` (settings and keybindings in parallel; keybindings fall back to `{}`), `applySettings(settings)` (settings Rust saved elsewhere, from `settings_changed`), `saveSettings(patch, { quiet? })` (sends only the changed parts, stores the merged settings `api.updateSettings` returns, toasts "Settings saved" unless `quiet`), `commitSettings(patch)` (the same, quiet, for a field's commit: resolves to Rust's field error or `null`, see [Field errors](#field-errors)), `saveKeybindings(bindings)` (stores Rust's answer and calls Burrow's `setBindingOverrides`), `applyKeybindings(bindings)` (the same for bindings saved in the other window), `setLaunchAtLogin(enabled)` (`api.autostartSet`, then patches `settings.launchAtLogin` so a later save keeps it; resolves whether it is on now, `null` on a toasted failure) |
| `viewState` | `uiState` (`UiState` from Rust: `sidebarHidden`, `inspectorHidden`, `hidePastEvents`, `collapsedTodoGroups`, `inspectorTab`; `EMPTY_UI_STATE` until it loads), `loadUiState`, `toggleSidebar`, `toggleInspector`, `toggleHidePastEvents`, `toggleTodoGroup(label)`, `setInspectorTab(tab)`, `showActivityTab` |
| `hub` | `hub` (the `HubView`, `null` until loaded), `shownDay` (`null`: today, so the window follows midnight), `loadHub` (`api.hubView(shownDay)`; one load at a time, with one more after it when something asked meanwhile; a stale answer for a day no longer shown is dropped, and an answer that is today resets `shownDay`), `showDay(day)` |

Every `viewState` change is written through `api.setUiState` by Burrow's `createAutosave`: 500 ms after the last one, at least every 2 s during steady changes, and at once when the window hides or unloads (tests call `flushAutosaves`).

Components select narrowly (`useStore((s) => s.uiState.sidebarHidden)`), never the whole store.
Reads outside the store stay on two hooks ([ADR 0042](adr/0042-reads-stay-on-useapiresult-and-pushes.md)):
`lib/usePushed.ts` `usePushed(load, subscribe, initial)` reads a value Rust pushes once and then follows its
event; Burrow's `useApiResult(key, fetcher, { toError?, onError?, keepData?, delayMs? })` loads a value from `api`
for a key: it fetches whenever the key changes (`null` fetches nothing), drops a reply for a superseded key or
after unmount, and returns `{ state, data, error, reload }`. A caller that shows `error` passes
`toError: toAppError`, so it is an `AppError` with its `message`.

## API boundary

Only `api.ts` files import `@tauri-apps/api` or `@tauri-apps/plugin-*`: the core's is `src/api/index.ts`, a
module's is `src/<module>/api.ts` ([ADR 0002](adr/0002-ipc-in-api-files.md)); `test/boundary.test.ts` enforces
it. `src/api/index.ts` exports `api`, a flat object of thin `invoke` wrappers for the commands in
[backend.md](backend.md#tauri-commands):

- settings and layout: `getSettings`, `updateSettings` (returns the settings as Rust saved them, repaired by
  `Settings::from_json`), `getKeybindings`, `keybindingEdit` (one Shortcuts edit), `getUiState`, `setUiState`;
- launch at login: `autostartSet`, `autostartStatus` (whether the LaunchAgent is installed, the truth that
  `settings.launchAtLogin` mirrors);
- the app: `runCommand(id)` (a Rust command, [commands.md](commands.md)), `launchListen`,
  `remoteReply(id, result, error)`, `openLogFolder`, `openUrl` (http(s) only), `chooseFolder` (`null` on
  cancel), `logError`, `shortcutsPause(paused)`;
- the palette: `paletteQuery(query)`, `paletteRun(command)`; the vault's and the overlay's calls
  ([vault.md](vault.md#commands), [windows.md](windows.md#commands-and-events));
- the subscriptions, one `on<Event>` per Rust event, each resolving to its unlisten function: `onLaunch` (one `LaunchEvent`),
  `onWindowOpened`, `onOpenSettings`, `onRemote`, `onToggleInspector`, `onShowActivityTab`, `onSettingsChanged`
  (the saved settings, from any window; `App` hands them to `applySettings`), `onKeybindingsChanged`, the
  `*_changed` events (`onContextChanged`, `onStatusChanged`, `onNoteChanged`, `onCalendarChanged`,
  `onCallChanged`, `onSlackChanged`, `onTimerChanged`, `onMusicChanged`, `onActivityChanged`), and those of the other pages (`onPanelSession`, `onQuickNoteTarget`,
  `onQuickNotePresentation`, the rail's `onRail*`, Stage's `onStageCollect` and `onStageAct`).

`toAppError(e)` normalizes a rejection: a value with a known `kind` and a `message` is an `AppError`; anything
else becomes `{ kind: "io", message }`. `ERROR_KINDS` lists every `ErrorKind` as a `Record`, so the compiler
notices a kind Rust adds. An `AppError` may carry `field` (`AppErrorField { path, message }`) for a form field.

The IPC types are generated from Rust with ts-rs ([ADR 0004](adr/0004-generated-ipc-types.md)) into
`src/api/types.gen.ts` (`bun run types`); never edit it. `src/api/types.ts` re-exports them plus the
frontend-only definitions: `TEXT_SIZES` (each `TextSize` with its `ui` and `data` pixel sizes),
`DEFAULT_TEXT_SIZE`, `ACCENTS` (mirrors Rust's list; keep them equal), `SYSTEM_ACCENT` (`"system"`),
`Keybindings` (a map of command id to binding, `null` unbinds; ts-rs cannot export Rust's alias) and
`EMPTY_UI_STATE`. It also writes the IPC types that hold Burrow's (`StatusRow`, `StatusGroup`, `Diagnostics`,
`ShortcutOverview` with `@burrow/ui`'s `MenuShortcut`): ts-rs would export Burrow's types next to the repo root,
not into `types.gen.ts`, so Rust's `Diagnostics` and `ShortcutOverview` derive no `TS`.

## Modules

`src/modules.ts` is the install list: the core first, then one line per module. A module is a folder of its
own (`src/<module>/`) with an `api.ts`, its slice (`registerSlice`), its scopes and page commands
(Burrow's `registerPageScope`, `registerPageCommands`) and its settings pages (`registerSettingsPage`), installed by one
function called from `installModules(window)`. Removing a module is deleting its folder and its line; the core
never imports a module. Daybook has no module yet.

`registry/settingsPages.ts` holds the Settings pages by id
([ADR 0046](adr/0046-the-settings-window-searches-every-row.md)). `registerSettingsPage({ id, group, label, icon,
intro?, Body, order?, keywords?, rows? })` adds or replaces one; `Body` gets `SettingsPageProps` (`s`, the
settings; `set(patch)`, a quiet save; and `commit(patch)`, the save for a field whose value Rust checks, which
resolves to Rust's field error), and a page that keeps its own state ignores them. `rows` (Burrow's
`SettingsRow`: `id` = the row's or group's `anchor`, `title` = its label or heading, `keywords`, `under` = the row
to reveal while this one isn't shown) lists everything the page shows under an anchor; the core pages' rows are
in `components/settings/searchRows.ts`, kept in step by `searchIndex.test.tsx` (Burrow's
`settingsIndexProblems`). `settingsPages()` returns the pages in nav order, the same array until a page
registers: by group (`GROUP_ORDER`: Setup, Your Day, Obsidian, Tools, System; other groups follow by name), then
`order`, then label. A page's id is also in Rust's `window::settings::PAGES`, which `settings:<page>` and the
palette read; a former page (Rust's `SECTIONS`) is now a group whose anchor is that id. `useSettingsPages()`
re-renders a caller when a page registers, so a module may register after the window opened.

## Commands

App-level actions are Rust commands ([commands.md](commands.md)); the page runs one with `api.runCommand(id)`.
The keys inside one window are Burrow's page commands (`@burrow/ui`, its `docs/ui.md` → Page commands):
`PageCommand` is `{ id, title, scope?, defaultBinding?, when?, repeatable?, aboveOverlays?, run }`; `when`
false means the command does not fire and its key passes on.

The core's are `APP_COMMANDS` (`commands/index.ts`). Every window registers all of them, so Settings can list
them; the scope keeps a key to its window: a command without a scope works in every window (heading "In every
window", `EVERY_WINDOW`), `hub` ("In the Daybook window") only in the Daybook window (`installCommands("main")`),
`quickNotes` ("In the quick notes editor") only in the editor (`installCommands("quicknotes")`, from
`QuickNotesApp`). `scopeTitle(scope)` is a group's heading in Settings and the `?` sheet.

| Id | Title | Scope | Default |
|---|---|---|---|
| `shortcuts.show` | Keyboard shortcuts (opens Burrow's `ShortcutsDialog`, not over another sheet; pressed again it closes it; `aboveOverlays`) | hub | ⇧? |
| `sidebar.toggle` | Toggle sidebar (`toggleSidebar`) | hub | ⌃⌘S |
| `inspector.toggle` | Toggle inspector (`toggleInspector`) | hub | ⌃⌘I |
| `quickNotes.present` | Present quick note (runs `notes:present`; while a note is loaded, `setQuickNoteLoaded`) | quickNotes | ⌥⌘P |
| `day.previous`, `day.next`, `day.today` | Previous / next day with a note, back to today (`showDay`; not while typing) | hub | P N O |
| `window.close` | Close window (runs `window:close`; not while a text field has the focus) | – | ⎋ |
| `zoom.in`, `zoom.out` | Larger text, Smaller text (step through `TEXT_SIZES`, saved quietly; past either end nothing changes; `repeatable`, `aboveOverlays`) | – | ⌘= ⌘- |
| `zoom.reset` | Default text size (`DEFAULT_TEXT_SIZE`; `aboveOverlays`) | – | – (⌘0 is the app menu's Daybook) |

The zoom commands are Burrow's `textSizeCommands` over Daybook's `TEXT_SIZES`, saving the setting; `zoom.reset` drops its
⌘0. Settings ⌘,, the
palette ⌘K, Close Window ⌘W and ⌘Q are app menu items running Rust commands; the native menu takes their keys
before the page sees them.

`installCommands(window)` remembers the window, registers the core scopes and `APP_COMMANDS` (an id that is
registered already is replaced) and applies the store's keybindings with `setBindingOverrides`; it is safe to
call again. Module scopes must be registered before their commands: `registerPageCommands` throws on an unknown
scope, which catches typos at install time.

- **Bindings** are Burrow's: stored as `Mod+Ctrl+Alt+Shift+Key` (`parseBinding`, `formatBinding`; `Mod` is ⌘)
  and shown in macOS order, `⌃⌥⇧⌘` then the key (`chordLabel`: `⇧⌘K`, `↩`, `⎋`, `Space`). `bindingOf(id)` is the
  user's override (from `keybindings.json`), else the default, else none. A control's tooltip names its key
  with `data-command="<id>"` (Burrow's `TooltipHost` appends it when it shows, also for the app menu's keys
  `setMenuKeys` gave); `useBindingLabel(id)` gives a component the current label. Key caps are Burrow's
  `KeyCaps` (one cap per key, from a binding or a Settings-notation shortcut).
- **Keys.** `installPageKeys` routes the Daybook window's and Settings' keys in the capture phase; Burrow's
  `keyVerdict` decides: nothing during text composition (also WebKit's key code 229); in a text field only ⌘
  and ⌃ combinations and a bare Escape; a recording shortcut field (`[data-recording]`) keeps every key; bare
  ↩ and Space on a focused button, link, checkbox or option stay with it; while a sheet, popover or menu is
  open (Burrow's overlay registry) only `aboveOverlays` commands run (`?` and zoom). A matched key is
  prevented and stopped; a held key is swallowed unless the command is `repeatable` (`zoom.in`, `zoom.out`).
  The quick-notes editor answers Escape itself and hands every other key to `handlePageKeydown`; the overlay
  is in [windows.md](windows.md#page-side).
- **Global shortcuts** in Settings notation (`shift+cmd+k`) have their helpers in `lib/shortcuts.ts`:
  `storedBinding` and `settingsShortcut` convert to and from Burrow's stored form (`Mod+Shift+K`),
  and `STANDARD_MENU_SHORTCUTS` lists the standard menus' keys; Burrow's `acceptsGlobal` says which recorded chords a
  global shortcut takes, and its `findTakenShortcut` finds a key among `SYSTEM_SHORTCUTS`, those and the menu's.

### Remote

`commands/remote.ts`: `answerRemote({ id, request })` answers a `remote` event from another process (the CLI
through the socket) and always replies with `api.remoteReply(id, result, error)`; a thrown error becomes the
`error` text. `RemoteRequest` has no variants yet, so every request is refused as unknown; a failed reply is
logged.

## Palette

The palette is an overlay view (`windows/panel/PaletteView.tsx`, view `palette`): a search field, the groups
Rust returns for what is typed (`api.paletteQuery` on every change; [commands.md](commands.md#palette)), a
footer with one button per prefix. ↑ ↓ move (wrapping), ↵ or a click runs `api.paletteRun(command)`; a failed
run shows its message in the footer. ↵ while the results for the typed text still load runs their first entry
once they are there, never an entry of the text before; a held ↵ runs once. Rows carry the kind's icon, the label, the detail and the shortcut as
key caps (`KeyCaps`).

## Sheets and toasts

`?` (`shortcuts.show`) opens Burrow's `ShortcutsDialog`, drawn by `components/ShortcutsHost.tsx` while
`commands/shortcutsSheet.ts` says it is open: the bound page commands of the scopes active when it opened,
innermost scope first and "In every window" last, each with its key caps; only the list scrolls.

Every sheet is Burrow's `Modal` (`@burrow/ui`, its `docs/ui.md`): it
focuses its first control unless a child took focus, keeps Tab inside, closes on Escape (only the topmost
overlay; not while a shortcut field records) and by its own buttons, never on a press on the scrim (`dismissOnScrim`
is off, and no Daybook sheet turns it on), and gives the focus back to the
element that opened it. A sheet carries its Stage anchor through `attributes` (`sheet:shortcuts`,
`sheet:link-question`, `sheet:reassign`, [stage.md](stage.md#windows-and-anchors)).

Toasts are Burrow's: `toast(kind, message, action?)` from `@burrow/ui`, drawn by its `Toasts` in the Daybook
window and Settings. Every error toast for a failed call goes through `fail` (or `showError`). Burrow counts a repeated message up (`×2`), keeps at most five (the oldest drops
out), dismisses them after 2.5 s (success), 4 s (info), 8 s (error) or 10 s with an action, and shows an error
as "Something went wrong" over its first line with the rest behind Details.
Burrow's `copyWithToast(text, "Copied <what>")` copies and confirms, or toasts that it could not copy.

## Menus and questions

The app's one menu is Burrow's ([ADR 0048](adr/0048-menus-are-drawn-in-the-page.md); look and keys:
[ux.md → Menus](ux.md#menus)); Daybook keeps no menu code of its own. Burrow holds the open menu in its module
state: `openMenu(entries, at, label?, options?)`, `openContextMenu(event, entries, label?)` and `closeMenu` open
and close it, `MenuHost` draws it (portaled to `document.body`), and every page command run closes it. Choices of
several are Burrow's `PopUpButton` (`value`, `options` of strings or numbers, `onChange`, `aria-label` or a
`<label htmlFor>`, `placeholder`, `search`, `disabled`; options take `disabled`, `title` and `attributes`). Every
window's `main.tsx` but the rail's and its tooltip's mounts `MenuHost`; Daybook's menus are only pop-up buttons today, the rail's
right-click is native.

Questions are Burrow's `confirm({ title, text, action, … })`, shown by its `ConfirmHost` in the Daybook window
and Settings; it resolves `true` on the action and `false` on Cancel or Escape. Its action
button is red unless the question passes `safe`, and focus starts on Cancel unless it passes
`defaultButton: "action"`. Daybook asks two: a link's change (`App.tsx` `answerLink`: `safe`, the action
focused; like every sheet it stays until the owner answers) and a shortcut reassignment
(Burrow's `ShortcutsPage`, with its `reassignQuestion`).

## Components

Shell components in `components/`:

- `Sidebar`: Burrow's `Sidebar` (the drag strip under the window buttons, the scrolling body, the footer) filled with the day header (weekday and
  date, a click runs `daily:open` today or opens that day's note; ‹ › step to the closest days with a note
  through `showDay`, disabled while `previousDay`/`nextDay` are null; "Back to Today" on another day), the "Tools" nav of `hub.tools` (a `.si` row per tool with
  its `TOOL_INFO` icon, title and `KeyCaps`, running its command; separators as hairlines), and the
  footer: what Slack shows (`SlackBadge` from `SlackStatus.tsx`, when `hub.slack` is set) and the Settings gear
  (runs `app:settings`; `data-command` names ⌘, in its tooltip); the ‹ › and Back to Today tooltips name their
  keys the same way.
- `hub/Board.tsx`: the toolbar titled `hub.title` with `TimeTrackerButton` (`hub/TimeTrackerButton.tsx`: runs
  `hub.timetracker.command` through `runBusCommand`, which shows the shown day in TimeTracker; its label comes
  from Rust), over the board, and the inspector toggle (`.inspector-toggle`,
  fixed in the window's lower right corner; its tooltip names the key). Its sections come with their steps, in
  the prototype's order: the Today card (the focus title with `hub.focusShortcut`), events and the timeline, a
  hairline, the routine and journal chips, a hairline, today's notes (the title with `hub.notesShortcut`).
- `hub/Inspector.tsx`: the right column: the toolbar ("N open", or "Activity" with a `TimeTrackerButton`; the
  Todos | Activity switch only when `hub.activityTab`, else the todos show and the chosen tab is kept), then
  `hub/ActivityTab.tsx` on the Activity tab ([ADR 0043](adr/0043-the-activity-tab-shows-timetrackers-timesheet.md)):
  `useActivityDay(day)` reads `api.timetrackerDay` through `useApiResult` (again every minute, on focus and on
  `activity_changed` while the window shows, and once when it shows again); "TimeTracker isn't running" with Open TimeTracker, else the Recorded total, the empty
  text and one `ActivityCard` per card (`hub/ActivityCard.tsx`: the timesheet card in the project's colour
  through `accentColor` from `Accent.tsx` on Burrow's `AccentDot`, graphite for an unlisted project, striped while
  `suggestedBy`, a pulsing dot while `running`, taller by `durationMs`; the spans as its tooltip; a click or ↵
  shows the day in TimeTracker); or `hub/TodoList.tsx`: `hub.todos` as foldable groups (`uiState.collapsedTodoGroups`),
  each todo a checkbox (`role="checkbox"`, runs `api.todoComplete`, then `loadHub`) and its text, which opens its
  note through `api.todoOpen`. `useOpenTodos` freezes the list at the first tick: a ticked todo keeps its row,
  checked and struck through, until the pointer leaves the list (`release`), so nothing moves under the cursor
  ([ux.md](ux.md#stable-controls)); a refused write brings it back unchecked with a toast. The count follows at
  once.
- `hub/TodaysNotes.tsx`: the board's last section, `hub.notes` as rows that open the day's note at the topic
  (`api.dailyNoteOpen(day, heading)`).
- `Toolbar`: the unified toolbar a view renders first: `title`, the actions as children;
  its empty space drags the window.
- `Field.tsx`: `InsetField` (the macOS field frame: icon, control, optional key caps from a `binding`; a click
  anywhere focuses the input).
- `Accent.tsx`: `accentColor(accent, shade)`, a TimeTracker project's colour at one of its shades, which Burrow's
  `AccentDot` paints.
- `RailWindowRoot.tsx`: the rail windows' root (Burrow's crash screen and `logUncaught`; see the start-up above).
- `lib/windowErrors.ts`: `logError`, `openLogFolder` and `logUncaught(source)`, for the crash screen and the
  windows without toasts.

### Overlay parts

`src/windows/panel/parts/` (exported by `index.ts`) holds what every overlay view builds from, in the
prototype's look ([ux.md](ux.md#overlays), [ADR 0028](adr/0028-overlays-follow-the-prototype.md)); their CSS is
in `src/windows/panel/panel.css`, which keeps the overlay's sizes over Burrow's palette classes. Views use these
instead of their own markup.

Every key handler of a text field ignores keys while an input method composes (`e.nativeEvent.isComposing`),
so the Return that confirms composed text never runs, sets, opens or saves anything; the overlay views,
Settings' search and fields, the menu's search, the link adder and Burrow's page keys (`keyVerdict`) all follow this.

- `index.ts` re-exports Burrow's panel parts: `PanelPrompt` (the small question above a view; a drag region),
  `PanelInput` (the 48px field row: an `icon` element, an optional `leading` part such as scope chips or the
  activity picker, the field, which takes the keyboard on open; `attributes={fieldStage(label, stage?)}` names
  the row for Stage, `panel:input` by default), `PanelList` (a `listbox`; grey selection, or
  `highlight={CONTEXT_HIGHLIGHT}` for the context's tint), `PanelOption` (an `option` row with `selected`, an
  optional `keys` column, `narrowKeys`, a `lead` icon element, `leadTone="secondary"`; `keepFocus`, on by
  default, keeps the keyboard in the field on a click), `PanelCaption` (a group's heading, not an option),
  `PanelFooter` (`hints`, `status`, `error`, children between them; a drag region; the status is a live region),
  `PanelHint` (`{ keys, label }`, one cap per key) and `PanelHintItem` (one hint's caps and label). It adds
  `ESCAPE_HINT` (`esc Cancel`), `CLOSE_HINT` (`esc Close`), `CONTEXT_HIGHLIGHT` and `fieldStage`.
- Panel views with a list under a field take their keys from Burrow's `useFieldListKeys` (↑↓ wrapping, PageUp/PageDown, Home/End, ↵ once) and scroll the highlighted row into view on its `keyMoves`; `ActivityView` ranks its suggestions with Burrow's `rankIndex`.
- `CurrentMarker.tsx`: `CurrentMarker` (the "Current" pill in a `context`'s colour, else the current one's).
- `PanelKey.tsx`: `PanelKey` (one outline key cap in a button or a palette prefix).
- `ProjectKeys.tsx`: `ProjectKeys` (the first nine names as ⌘1…⌘9 caps) and `MAX_PROJECT_KEYS`.
- `PanelChoices.tsx`: `PanelChoices` (a form row of choices, one or several pressed; one Tab stop, ← → move).
- `PanelSegmented.tsx`: `PanelSegmented` (`label`, `segments` with an optional tooltip `title`, `value` or
  `null`, `onPick`); clicks leave the keyboard in the field.

`src/windows/panel/dragRegion.ts` `DRAG_REGION` spreads `data-tauri-drag-region="deep"` on the grabber
(`PanelApp`); Burrow's `PanelPrompt` and `PanelFooter` carry their own ([windows.md](windows.md#the-overlay)).

## Settings

`components/settings/SettingsWindow.tsx` fills the Settings window with Burrow's `SettingsWindow` (`@burrow/ui`,
its `docs/ui.md` → Settings): the page list grouped under a drag strip with its search (typing replaces the list
with the ranked pages and rows, a row hit two lines; Enter opens the first hit; the first Escape clears), and the
shown page's title (a drag region), `intro` and body. Each registered page becomes one Burrow page, kept while its
registration stays: the title is its `label`, the icon its lucide icon, and the component a wrapper that reads the
settings from the store and renders `Body` with `s`, `set` (`saveSettings` quietly, so every change applies at
once) and `commit` (`commitSettings`) inside `.settings-page`, Stage's `settings:<page>`. A `MutationObserver`
marks Burrow's nav buttons (`data-page`) as Stage's `settings-nav:<page>`. `SettingsWindow` takes no props: Burrow's `useSettingsRoute` (`record: false`, each page body records its own
view) opens it at `?page=` and follows `api.onOpenSettings` (`open_settings`) and the owner's picks; a row id
becomes the `reveal` (new per request), which scrolls the element with that `anchor` into view and washes it once
(`data-found`), or its `under` row while it isn't shown. `commands/index.ts` registers Burrow's
`settingsWindowCommands` in the `settings` scope (active in the Settings window only): `settings.search` (⌘F,
`focusSettingsSearch`) and `settings.close` (Escape, the `window:close` command). The scope lies inside the
unscoped `window.close`, so Escape closes once; `exclusiveWith` lets both hold the key on the Shortcuts page.
The app menu owns ⌘F (`search:open`), so while Settings is in front Rust sends `settings_find` and `useFindKey`
calls `focusSettingsSearch` ([windows.md](windows.md#settings)). Nothing renders until the settings are loaded.

A page's blocks are Burrow's: `Group` (heading, `description`, `anchor`), `Row` (`anchor`, `icon`, `stacked`,
`nested`, `disabled`), `Switch` (a disabled one dims its row), `SwitchInput` (`readOnly` for a fixed value: the
Daybook tool's Window switch), `SegmentedRow`, and the fields `TextField` and `NumberField`, which commit on blur
or Return through `onCommit` and keep a refused value with its message under the field
([D7](#field-errors)); a field inside a line of its own is `DraftField bare` (a whole number with `type="number"`
and `min`/`max`). `controls.tsx` holds Daybook's own parts: `Unindexed` (rows the search finds by their page
only), `ControlRow` (controls without a label: a repeating item's lines, or a value right under its switch),
`EntryFooter` (an item card's last row: Add on the left, its `ItemActions` at the end), `AddButton` (adds an item
below a list of cards), `PathText` (a path with `~/`, selectable), `LeadSwitch` (a workflow block: switch, name or
`title`, `accessory`, then a `.form-grid`), `FormRow` (a small label and a left-aligned control with an optional
`hint`) and `FormText` (a `DraftField` as a `FormRow`), which lay out the Workday page, call detection, absence
rules and reminders; `InlineSwitch` (a switch with its text to the right, a `FormRow` control) and `Checkbox` (a
checkbox with its label, `.check`). `fields.tsx` holds the card-per-item fields: `ColorField`, `ToggleChips` (a
few options picked as chips, the chosen ones filled; `contextChoices` titles the contexts), `DaysField` (weekday
chips), `TimeRangeField` (two `DraftField` times; `openEnd` lets the end be cleared), `CommitInput` (a
`DraftField` that saves its trimmed text), `ItemActions` (↑ ↓ when given `onMove`, and a trash icon when given
`onRemove`, named Move Up, Move Down and the remove label), `moveItem`, `replaceItem`; `listEditor.tsx`
`useListEditor(list, save)` gives a list's `change`, `move`, `remove`, `add` and `actions(index, removeLabel?)`,
each saving the whole list, and `key(index)`, a row key that follows its item through moves and removals.
`SlackStatusField.tsx` `SlackStatusEditor`, a Slack status to set: a Slack-like bar (`aria-label` Edit Slack
status) that opens Emoji, Status text and Presence on one line and the Keep the status checkbox below (emoji and
text disabled while it is checked).

`pages.tsx` registers the core pages (`registerCoreSettingsPages`):

| Group | Page (id; sections) | Holds |
|---|---|---|
| Setup | Connections (`connections`; `vault`, `calendar`, `slack`, `jira`, `timetracker`) | `ConnectionsPage`, a group each. `VaultGroups`: Vault (the folder through `api.chooseFolder`, its name, the daily notes' folder and format and today's note from `api.vaultInfo`) and Obsidian CLI (its state and a custom path). `CalendarGroup`: the calendar access with Allow Access… or Open Privacy Settings (`useCalendarInfo`: `api.calendarInfo`, read again on `calendar_changed`). `SlackGroup`: not connected, the user token field and Connect (`api.slackConnect`); connected, the identity, Test Connection (`api.slackTest`) and Remove Token (`api.slackDisconnect`); `api.slackInfo`, read again on `slack_changed` ([slack.md](slack.md)). `JiraGroup`: Browser fallback URL (used when Taskboard is missing or can't show the issue, with an example of where 6805 opens) and Default project; Rust validates both on save and a refused value shows its field error ([Field errors](#field-errors)). `TimeTrackerGroup`: the command line tool (state, version, path; Open TimeTracker when it isn't running); the project card adds `TimeTrackerProjectsField` (linked TimeTracker projects with a colour dot and client, type-to-add through the shared `LinkAdder`, matching project or client names) |
| Setup | Contexts (`contexts`), Projects (`projects`) | one card per item (`ContextsPage`, `ProjectsPage`); a context's calendars are checkboxes of this Mac's calendars (`ContextCalendars`), a chosen one missing here stays listed; its last row, "Rail at the screen edge" (`railAtEdge`), is disabled and off while Rail → Show at the screen edge is off for every context |
| Your Day | Workday (`workday`; former `workflows`) | `WorkdayPage`: "When you pick a status" (the Slack channel, then a `LeadSwitch` block per status: its workflow switch in `slack.manualWorkflows`, its suggested channel message in `statusMessages`, the first Working's, Off's "Ask first" = `endOfDay.enabled`; the Slack channel and each status's Slack status, `SlackStatusField`) and "End-of-day check" (reminder, question, link, the messages for yes and not yet; the required ones ignore an empty value) ([status.md](status.md#settings)); "Daily focus" (`focus.enabled`, `focus.endOfDayTitle`) |
| Your Day | Calls (`calls`) | `CallsPage` (`useCallsInfo`: `api.callsInfo`, read again on `call_changed` and window focus): Call detection (`calls.detection`) (Watch apps = `meetings.detection`; Now with Check Now running `meetings:check`; Accessibility, Allowed or Allow Access…, warning while an enabled trigger without a built-in check can't read titles; Automation after a refusal), then a `LeadSwitch` block per trigger in the same card (its switch, "During a [name] call" or "While [name] is running", ↑ ↓ and trash; the built-in check's text or the macOS app with Choose… and the window title; its Slack status), Add <missing built-in> and Add Other App… (`api.callsPickApp`), then Joining a call (`joining`: Start first with remove buttons and Add App…, the app per service with Use Default and Choose…) ([presence-and-calls.md](presence-and-calls.md)) |
| Your Day | Absences (`absences`) | `AbsencesPage`: "Before an absence", a `LeadSwitch` block per rule ("Absence starts within [N] hours", trash; its Slack status) and Add Rule, then "What counts as an absence" (titles, busy blocks, time zone label) |
| Your Day | Reminders (`reminders`) | `RemindersPage`: one card, a `LeadSwitch` block per rule in order (its switch and title, ↑ ↓ and trash for meeting and todo rules): the meeting's minutes before, the todos' span and time range (`TimeRangeField openEnd`), the due time of a routine or journal group; Move Up/Down, Remove for meeting and todo rules, Add Upcoming meeting / Open todos |
| Obsidian | Daily Note (`daily-note`) | `DailyNotePage`: the fallback folder and format; the sections in `dailyNote.order`, each with its heading level and text, moved up and down (the notes heading is one line, `dailyNote.notes`) |
| Obsidian | Routines (`routines`) | `RoutinesPage`: a card per routine (Name, with two or more contexts the Contexts as `ToggleChips`, `TimingFields`; then one line per item: Item and its `ItemActions`, Link and the weekday chips below; an `EntryFooter` with Add Item and the routine's `ItemActions`); Add Routine. A new routine gets its id from its name in Rust on save ([routines.md](routines.md)) |
| Obsidian | Journal (`journal`) | `JournalPage`: a card per group (Name, Callout type, Folded, `TimingFields`: the due switch and window, "Opens by itself"; then one line per question: Question, Answer kind and its `ItemActions`, the Hint below; an `EntryFooter` with Add Question and the group's `ItemActions`); Add Group. A renamed group keeps its reminder rule (`journal::follow_renamed_groups` on save) |
| Obsidian | Search (`search`) | `SearchPage`: one row per scope (Scope name, Folders and scopes as a comma list, Move Up/Down, Remove Scope), Add Scope (the first free `scope<n>`), the problems from `api.searchScopes()`; Never search: Excluded folders as a comma list |
| Tools | Tool Order (`tools`) | `ToolOrderPage`: every tool in order with its `TOOL_INFO` (`toolInfo.ts`: label, description, icon), Rail and Window switches (the Daybook tool's Window switch is read-only), Move Up and Move Down |
| Tools | Rail (`rail`) | `RailPage`: ("Show or Hide the Rail" runs `rail:toggle`), Showing the Rail (show at the edge, edges, trigger zone and span, delays, during meetings with the call's edge and position), Look (appearance, shape, size, highlight, position, captions, fade when idle), Tooltips (delay, choices) |
| Tools | Links (`links`) | `LinksPage`: one card "Quick access", a line per link (title; collapsed to a summary of its rules; details: URL, Context and Project `ToggleChips`, `LinkRuleFields`: weekdays, time window, meeting with its window and lead minutes; Pinned), Move Up/Down, Remove Link, Add Link |
| Tools | Music (`music`) | `MusicPage`: one card "Playlists and stations", one line per entry (Name, Kind, the source: a playlist from the library or by name, an artist found with the search, or an Apple Music link; Shuffle for a playlist; ↑ ↓ and trash), then Add Entry and Load My Playlists. The context card adds `ContextMusicFields` (during a call, pause on Break and Done for today, start with the workday, resume) |
| System | General (`general`) | `LaunchAtLoginSwitch` (Burrow's `LaunchAtLoginRow`): checked from `api.autostartStatus()` through `useApiResult` (the LaunchAgent, not the stored setting), changed through `setLaunchAtLogin` |
| System | Appearance (`appearance`) | `AppearancePage`: Look: "Light mode scheme" and "Dark mode scheme", stacked rows of three tiles each (Burrow's `SchemePicker`, a miniature window per scheme carrying its `data-scheme`, checked for `lightScheme` or `darkScheme`), Accent (Burrow's `AccentRow` over `ACCENTS`, System first); Text: Text size (Burrow's `TextSizeRow`); Day timeline: Starts at and Ends at (`timeline.firstHour`, `lastHour`) |
| System | Shortcuts (`shortcuts`) | `ShortcutsPage`: Burrow's `ShortcutsPage` (a filter field, a recorder per row with Reset and Remove in kept slots, the reassign question; shortcuts pause while one records, `api.shortcutsPause`) with the groups of `shortcutRows.ts`: "In every app" (`globalGroup`: the global shortcuts from `api.shortcutOverview()`, converted between Settings notation and the stored form, a key macOS or the menu holds named as "Also used by …", a note when this build registers none; saved into `settings.hotkeys` by `withHotkey`), "In every Daybook window" (`menuGroups`: the app menu's keys, fixed, through Burrow's `menuShortcutGroups` with `oneGroup`), then the page commands of every window by scope (Burrow's `commandShortcutGroups`, group ids `commands:<scope>`, a command that stands in for another (`fallbackFor`) has no row; each Reset, Remove or recorded key saved as one edit through `editKeybinding` → `api.keybindingEdit`, applied in Rust; Reset drops the override) |
| System | Automation (`automation`) | `AutomationPage`: the `daybook` command (path, linked, a test command with Copy, examples), the HTTP API (switch, state, port, the token with Copy and New Token, curl examples), then `PresentationsGroup` (Allow presentations, its state, the discovery file with Show in Finder, the Stage register command with Copy, the last presenter request in Burrow's `timeAgo`; [stage.md](stage.md)); `api.automationInfo()` through `useApiResult`, again when a switch or the port changes and every 3 s while open |
| System | Privacy & Data (`privacy`) | `PrivacyPage`: from `api.aboutInfo()` (`about_info`): On this Mac (the config dir, the vault path, the Keychain service and accounts of the tokens), then Sent elsewhere (each host of `net::HOSTS` with what it receives, `Unindexed`; the sibling apps through their CLIs; the Action log row naming `Actions.log` with Open Log Folder, `app:logs`) |
| System | Diagnostics (`diagnostics`; former `status`) | `DiagnosticsPage`: diagnostics from `api.diagnosticsGet()` on Burrow's `DiagnosticsGroups` (`settings/DiagnosticsGroups.tsx`: a card per group, each value with its tone icon copies on a click, a row's command becomes its button through Burrow's `statusDiagnostics`, its callback runs the command, reports a failure with `fail` and reads the groups again; reloaded on show and focus) |
| System | About (`about`) | `AboutPage` (Burrow's `AboutPage`): name and version, the data folder with Show Data Folder (`DataFolderRow`, `app:data`) and the log folder with Open Log Folder (`LogFolderRow`, `app:logs`), each under its path, from `api.aboutInfo()`; its search rows (`ABOUT_ROWS`) are Burrow's `settingsIndexRows().about` plus the "config" keyword on Data |

### Field errors

Loads repair; a save Rust refuses answers with `AppError::InvalidField` (`field.path`, `field.message`;
[ADR 0013](adr/0013-one-settings-model-imported-once.md)). Today that is Connections → Jira: a Browser fallback URL
that doesn't start with `https://` (or `http://`) and a Default project that isn't a project key
(`jira::checked_settings`, paths `jira.baseUrl` and `jira.defaultPrefix`). Those fields commit through
`commit` → `commitSettings`, which resolves to Rust's message through `refusalOf` (`state/requests.ts`, Burrow's
request helpers with `fieldMessageOf`: the `field.message` of an `invalidInput` error); any other failure is
toasted and its "Could not save settings" stays under the field. The field keeps the typed text with a red frame
and the message in `--danger-text` under it; a new edit and commit, Escape (the saved value comes back) or a
save that succeeds clears it.

## Styling

The CSS is plain and global, imported by `styles/index.ts` in cascade order: `layers.css` (the cascade layer
order `reset, burrow`), the four palettes `styles/palettes/{content,sidebar}-{light,dark}.css`, Burrow's shared
stylesheets (`@burrow/ui/styles.css`: metrics, motion, base, the controls and the shared components, all in the
`burrow` layer), `theme.css` (`--px`, Daybook's own and differing tokens, the sidebar's token mapping, the
accents), `motion.css` (Daybook's own durations and easings, [ux.md](ux.md#motion)), `context.css` (a context's
colour as `--context`), then one stylesheet per layer: `base.css` (the `reset` layer, the transparent page, the
focus ring, text utilities), `controls.css` (Daybook's differences from Burrow's controls of
[ux.md](ux.md#controls)), `shell.css` (the grid, the toolbar, the empty view, the crash screen; the Daybook
window's `--hairline`, `--wash` and `--wash-strong`), `sidebar.css`, `board.css` (the board's sections),
`activity.css` (the Activity tab's timesheet cards), `overlays.css` (Daybook's differences from Burrow's sheets, toasts and tooltip; the shortcut overview) and
`settings.css`. The overlay page has its own `src/windows/panel/panel.css` (the parts and views, in px) and
`search/search.css`. Icons come from `lucide-react`. Token names and roles are in
[ux.md](ux.md#appearance-and-tokens).

- **Appearance.** `lib/theme.ts` maps the settings onto Burrow's appearance (`@burrow/ui`, `theme/`):
  `schemesOf` turns `lightScheme` and `darkScheme` into a scheme per macOS mode, and `lookOf` turns the settings into the `Look` that Burrow's `useLook` (each
  window root: `App`, `SettingsApp`, the quick-notes editor) or `applySettingsLook` (the overlay, once per
  session) set `data-scheme` (`default`, `light`, `dark`) and `data-accent` on `<html>` and `--ui-font-size` and
  `--data-font-size` from the `textSize` entry of `TEXT_SIZES` (`applyTextSize`). Burrow follows a macOS
  switch. `applyEntryLook` (each entry file) paints the look the last window remembered, else Default in light mode and Dark in
  dark mode, before the first render. The rail and its tooltip follow their own Look (`system`, `light`,
  `dark`) through `followAppearance` (`useRailTheme`, `windows/rail/railLook.ts`), which remembers nothing, so
  they never change the next window's first paint. `system` maps `--accent` to WebKit's `AccentColor` and `--text-on-accent` to
  `--on-system-accent`. The native window theme is never set, so it follows macOS
  ([ADR 0010](adr/0010-a-scheme-per-system-mode.md)). The palettes match `[data-scheme="…"]` on any element, so
  any element can preview a scheme (the scheme tiles do).
- **Sidebar tokens.** The sidebar uses `--sidebar-*` only; inside `.sidebar`, `theme.css` maps `--text`,
  `--text-secondary`, `--text-muted`, `--border`, `--fill-hover` and `--sel` to the sidebar set, so shared controls follow it, and
  re-derives `--accent` from the hues of its tone.
- **No color literals** (`#hex`, `rgb(`, `hsl(`) outside `styles/palettes/`
  ([ADR 0026](adr/0026-the-daybook-window-follows-the-prototypes-look.md)); `styles/colors.test.ts` scans.
- **Burrow's styles.** Daybook's own rules are unlayered, so they win over Burrow's `burrow` layer whatever
  their specificity; an element rule that must stay under Burrow's classes goes into `@layer reset`
  (`base.css`). Where Daybook renders a Burrow class (`.btn--primary`, `.segmented__btn`, `.toast__text`,
  `.sheet`, `.toast`, `.tooltip`, `.inline-alert`, `.menu__check`, `.sidebar__*`, `.settings__*`, `.settings-nav__*`, `.settings-group__*`, `.settings-row__*`, `.settings-field__*`,
  `.settings-tile*`, `.settings-status*`, `.crash__*`) its stylesheet sets only what differs
  from Burrow's rule. A box that scrolls carries Burrow's `.scroller` (`.scroller--x` sideways only); no
  Daybook rule sets `overflow: auto` or `scroll`.
- **Sizing.** Chrome scales with the text size: `--px` is `calc(1rem / 13)` (`theme.css`) and Burrow's metrics
  and Daybook's own sizes are multiples of it or in rem of `--ui-font-size`. The Daybook window's board and
  sidebar, the menus, the tooltip and the overlay panel use the prototype's px values instead. Spacing uses
  `--space-*`, type the `--fs-*` scale; the toolbar height and the traffic lights are px.
- **macOS look** ([ADR 0026](adr/0026-the-daybook-window-follows-the-prototypes-look.md)). The sidebar spans the window's height under the
  traffic lights; without it the toolbar leaves `--traffic-lights` for them. `data-tauri-drag-region` marks
  draggable areas; `user-select: none` applies globally, inputs and `.selectable` opt back in. The body is
  transparent; `sidebar.css` makes the sidebar transparent where its tone matches `prefers-color-scheme`, so
  the window's vibrancy shows through; the Default scheme's dark sidebar in light mode stays opaque.

## Tests

- **Setup.** Vitest with jsdom (`vite.config.ts`, `bun run test:ui`). `src/test-setup.ts` loads the jest-dom
  matchers, cleans up after each test, registers the core scopes and settings pages before each test
  (imported lazily, so a test file's `vi.mock` is in place first), stubs `ResizeObserver`, `matchMedia` and
  the clipboard, and sets `navigator.platform` to Mac, so `Mod` is ⌘.
- **Mocking.** UI tests mock only the `src/api` module:

  ```ts
  vi.mock("../api", async (orig) => ({ ...(await orig<object>()), api: (await import("../test/apiMock")).createApiMock() }));
  const mocked = vi.mocked(api, true);
  mocked.getSettings.mockResolvedValue(settings({ accent: "blue" }));
  ```

  `createApiMock()` (`src/test/apiMock.ts`) is Burrow's `mockApi<typeof api>()` (`@burrow/ui/testing`): every
  `api` member is a `vi.fn()` around a harmless default; a new `api` member needs a default there, or the type
  check fails. It imports from `../api/types` only, never the store or `../api`.
- **Events.** Every `onX` of the mock subscribes to the one `events` hub of `apiMock.ts` (Burrow's
  `createEventHub<EventPayloads>()`, keyed by Rust's event names). A test fires an event with
  `events.emit("settings_changed", settings())` (inside `act`; `undefined` for an event without a payload) and
  waits for a subscription with `events.listening("settings_changed")`. A new event needs its entry in
  `EventPayloads` and its `onX: events.on("…")` in the mock.
- **Overlay footers.** `src/test/panelHints.ts` `hintKeys(label)`: the key caps of the footer hint with that
  label, in order, or null when the footer shows none.
- **Fixtures.** `src/test/settings.ts`: `settings(patch)`, Rust's `Settings::default()` (`src/test/default-settings.json`, kept exact by a Rust drift test; `UPDATE_FIXTURES=1` rewrites it) with the orange accent.
- **Store and commands.** Reset with `resetStore(patch)` and `vi.clearAllMocks()` in `beforeEach`; a test of
  keys or the palette calls `installCommands()` and Burrow's `installPageKeys` itself; the setup resets
  Burrow's page commands, scopes and overlays after each test (`resetPageCommands`, `resetOverlays`).
- **Scans.** `test/boundary.test.ts` (Tauri imports only in `src/api/index.ts` and `src/<module>/api.ts`),
  `styles/colors.test.ts` (no color literals outside the palettes; exactly the four palette files; both
  content palettes and both sidebar palettes define the same custom properties), `styles/contrast.test.ts`
  (Burrow's OKLCH math and `paletteColors` with its `contrastRatio`, `hexToRgb` and `over`; then each content palette's
  `--text-secondary` at 4.5:1 and `--text-muted` at 3:1 on its background; each sidebar palette's `--sidebar-text` and
  `--sidebar-muted` at 4.5:1 and its tone's accent hues at 3:1 on `--sidebar-bg`).
- **Style.** Query by role or text, drive the UI with `userEvent`, and assert what is visible or which `api`
  call was made. Test files are written by the `write-ts-unit-test` agent
  (`.claude/rules/ts-test-conventions.md`).
