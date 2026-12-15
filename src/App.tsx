import { useEffect } from "react";
import { confirm, ConfirmHost, installPageKeys, isDocumentVisible, runPageCommand, runVia, useRecordedOverlays, setMenuKeys, toast, Toasts, trackWindowFocus, useLaunchEvents, useWindowErrors } from "@burrow/ui";
import { api, toAppError, type LaunchEvent, type LinkQuestion } from "./api";
import { Board } from "./components/hub/Board";
import { Inspector } from "./components/hub/Inspector";
import { ShortcutsHost } from "./components/ShortcutsHost";
import { Sidebar } from "./components/Sidebar";
import { toastError, toastUnexpected } from "./lib/toast";
import { installCommands } from "./commands";
import { answerRemote } from "./commands/remote";
import { useSettingsLook } from "./lib/theme";
import { useContextColor } from "./lib/useContextColor";
import { onShown } from "./lib/visible";
import { flushUiState, useStore } from "./state/store";
import "./styles";

function handleLaunchEvent(event: LaunchEvent) {
  if (event.type === "error") toastError(event.message);
  if (event.type === "notice") toast("info", event.message);
}

const LINK_STAGE = { "data-stage": "sheet:link-question", "data-stage-label": "Confirm the link's change", "data-stage-role": "region" } as const;

/** A link's change runs only after the owner confirms it here; the sheet stays until it is answered. */
async function answerLink(question: LinkQuestion) {
  const { title, text, action } = question;
  const confirmed = await confirm({ title, text, action, safe: true, defaultButton: "action", dismissOnScrim: false, attributes: LINK_STAGE });
  try {
    await api.linkAnswer(question.id, confirmed);
  } catch (e) {
    toastError(toAppError(e).message);
  }
}

function useBackendEvents() {
  useEffect(() => {
    const { loadUiState, loadHub, applySettings, applyKeybindings, showActivityTab } = useStore.getState();

    void loadUiState();
    // The app menu's keys, for tooltips that name them (`Settings (⌘,)`); they never change while the app runs.
    void api.shortcutOverview().then(({ menu }) => setMenuKeys(Object.fromEntries(menu.map((key) => [key.command, key.key]))), () => {});
    void loadHub();
    // A hidden window reads nothing: it sits in the menu bar most of the day and reloads when it shows.
    const reloadHub = () => {
      if (isDocumentVisible()) void loadHub();
    };
    const stopWatchingShown = onShown(reloadHub);
    // The greeting and the day follow the clock.
    const everyMinute = window.setInterval(reloadHub, 60_000);
    const unlisten = [
      api.onRemote((e) => void answerRemote(e)),
      api.onSettingsChanged((settings) => (applySettings(settings), reloadHub())),
      api.onKeybindingsChanged(applyKeybindings),
      // Like its key, it waits while a sheet or popover is open.
      api.onToggleInspector(() => runVia(null, () => runPageCommand("inspector.toggle"))),
      api.onShowActivityTab(showActivityTab),
      api.onLinkQuestion((question) => void answerLink(question)),
      api.onContextChanged(reloadHub),
      api.onStatusChanged(reloadHub),
      api.onNoteChanged(reloadHub),
      api.onRoutinesChanged(reloadHub),
      api.onCalendarChanged(reloadHub),
      api.onCallChanged(reloadHub),
      api.onSlackChanged(reloadHub),
      api.onTimerChanged(reloadHub),
      api.onMusicChanged(reloadHub),
      api.onWindowOpened(reloadHub),
    ];

    const removePageKeys = installPageKeys();
    window.addEventListener("beforeunload", flushUiState);
    return () => {
      window.clearInterval(everyMinute);
      stopWatchingShown();
      unlisten.forEach((p) => void p.then((fn) => fn()).catch(() => {}));
      removePageKeys();
      window.removeEventListener("beforeunload", flushUiState);
    };
  }, []);
}

/** Re-installing applies the user's keybinding overrides, which arrive with the settings; launch events wait
 *  for the commands. A failed settings load toasts on its own, and launch events still get through. */
const installCommandsThenListen = () =>
  useStore
    .getState()
    .loadSettings()
    .then(() => installCommands("main"))
    .then(() => api.launchListen());

function useLaunchRequests() {
  useLaunchEvents<LaunchEvent>({
    listen: api.onLaunch,
    ready: installCommandsThenListen,
    handle: handleLaunchEvent,
    onError: (e) => toastError(`Launch request failed: ${toAppError(e).message}`),
  });
}

/** Hiding the sidebar or the inspector removes it; `main` keeps its tree position so the board keeps its state. */
function Workspace() {
  const sidebarHidden = useStore((s) => s.uiState.sidebarHidden);
  const inspectorHidden = useStore((s) => s.uiState.inspectorHidden);
  const className = ["workspace", sidebarHidden && "no-sidebar", inspectorHidden && "no-inspector"].filter(Boolean).join(" ");
  return (
    <div className={className}>
      {!sidebarHidden && <Sidebar />}
      <main className="main">
        <Board />
      </main>
      {!inspectorHidden && <Inspector />}
    </div>
  );
}

export default function App() {
  const settings = useStore((s) => s.settings);
  useSettingsLook(settings);
  useBackendEvents();
  useLaunchRequests();
  useRecordedOverlays();
  useWindowErrors(toastUnexpected);
  useContextColor();
  useEffect(trackWindowFocus, []);

  return (
    <>
      <div className="app">
        <Workspace />
      </div>
      <ShortcutsHost />
      <ConfirmHost />
      <Toasts />
    </>
  );
}
