import { unlisten } from "@burrow/ui";
import { useEffect, useState, type KeyboardEvent } from "react";
import { Music } from "lucide-react";
import { api, toAppError, type MusicEntry, type MusicListItem, type MusicState } from "../../api";
import { entryLabel } from "../../lib/music";
import { cycle, useKeyScroll } from "./listKeys";
import { CLOSE_HINT, CONTEXT_HIGHLIGHT, CurrentMarker, fieldStage, PanelFooter, PanelInput, PanelList, PanelOption, type PanelHint } from "./parts";

const VOLUME_STEP = 10;
const SHORTCUT_ROWS = 9;
const DIRECTION: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
const VOLUME_BY_KEY: Record<string, number> = { ArrowUp: VOLUME_STEP, ArrowDown: -VOLUME_STEP };

const listItem = (entry: MusicEntry): MusicListItem => ({ id: entry.id, name: entryLabel(entry) });

/** ⌘1…⌘9's row number from `e.code`, else 0. */
const digitKey = (code: string) => Number(/^Digit([1-9])$/.exec(code)?.[1] ?? 0);

function stateLine(music: MusicState): string {
  const name = music.track ?? music.entries.find((entry) => entry.id === music.entry)?.name;
  if (music.player === "playing") return name ? `Playing · ${name}` : "Playing";
  if (music.player === "paused") return name ? `Paused · ${name}` : "Paused";
  return "Nothing is playing";
}

function hints(music: MusicState | null, entries: number): PanelHint[] {
  return [
    ...(entries > 0 ? [{ keys: ["↵"], label: "Play" }] : []),
    { keys: ["⌘P"], label: music?.player === "playing" ? "Pause" : "Resume" },
    ...(typeof music?.volume === "number" ? [{ keys: ["⌘↑", "⌘↓"], label: "Volume" }] : []),
    CLOSE_HINT,
  ];
}

function Volume({ volume }: { volume: number }) {
  return (
    <span className="music-volume" aria-label={`Volume ${volume} %`}>
      <span className="music-volume-track" aria-hidden="true">
        <span className="music-volume-fill" style={{ width: `${volume}%` }} />
      </span>
      <span className="music-volume-text o3" aria-hidden="true">
        {volume} %
      </span>
    </span>
  );
}

/** ⌘ alone, so ⌃ and ⌥ combinations stay free. */
const commandOnly = (e: KeyboardEvent) => e.metaKey && !e.ctrlKey && !e.altKey;

/** Music's state, kept current by `music_changed`. Without an answer from Music, the saved entries still show, with the reason. */
function useMusicState() {
  const [music, setMusic] = useState<MusicState | null>(null);
  const [saved, setSaved] = useState<MusicListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.musicState().then(setMusic, (e) => {
      setError(toAppError(e).message);
      api.getSettings().then((settings) => setSaved(settings.music.map(listItem)), () => setSaved([]));
    });
    const subscription = api.onMusicChanged(setMusic);
    return () => unlisten(subscription);
  }, []);

  return { music, setMusic, entries: music?.entries ?? saved, error, setError };
}

/** Pick what plays, pause and set Music's volume, all from the keyboard. */
export function MusicView() {
  const { music, setMusic, entries, error, setError } = useMusicState();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const [starting, setStarting] = useState<string | null>(null);

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (entries ?? []).filter((entry) => words.every((word) => entry.name.toLowerCase().includes(word)));
  const current = Math.min(selected, Math.max(0, shown.length - 1));
  const { ref: activeRef, keyMoved } = useKeyScroll<HTMLLIElement>();

  const act = (request: Promise<MusicState>) =>
    request.then(
      (next) => {
        setMusic(next);
        setError(null);
      },
      (e) => setError(toAppError(e).message),
    );

  const play = (entry: MusicListItem | undefined) => {
    if (!entry || starting) return;
    setStarting(entry.name);
    api
      .musicPlay(entry.id)
      .then(() => api.panelClose())
      .catch((e) => {
        setStarting(null);
        setError(toAppError(e).message);
      });
  };

  const changeVolume = (change: number) => {
    const volume = music?.volume;
    if (typeof volume !== "number") return;
    void act(api.musicVolume(Math.max(0, Math.min(100, volume + change))));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const command = commandOnly(e);
    const digit = command ? digitKey(e.code) : 0;
    const step = DIRECTION[e.key];
    if (command && e.code === "KeyP") {
      e.preventDefault();
      if (!e.repeat) void act(api.musicToggle());
    } else if (command && VOLUME_BY_KEY[e.key]) {
      e.preventDefault();
      changeVolume(VOLUME_BY_KEY[e.key]);
    } else if (digit) {
      e.preventDefault();
      if (!e.repeat) play(shown[digit - 1]);
    } else if (step && !e.metaKey && shown.length > 0) {
      e.preventDefault();
      setSelected(cycle(current, step, shown.length));
      keyMoved();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!e.repeat) play(shown[current]);
    }
  };

  return (
    <div className="panel-card">
      <PanelInput
        icon={<Music size={20} aria-hidden="true" />}
        attributes={fieldStage("Music entry")}
        aria-label="Entry"
        placeholder="Play…"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setSelected(0);
          keyMoved();
        }}
        onKeyDown={onKeyDown}
      />
      {music && (
        <div className="music-state">
          <span className="grow-text o2">{starting ? `Starting ${starting}…` : stateLine(music)}</span>
          {typeof music.volume === "number" && <Volume volume={music.volume} />}
        </div>
      )}
      <PanelList highlight={CONTEXT_HIGHLIGHT} className="music-list" aria-label="Music">
        {entries && shown.length === 0 && (
          <li role="presentation" className="panel-empty">
            {entries.length === 0 ? "No music yet. Add playlists in Settings → Music." : "No matching entry."}
          </li>
        )}
        {shown.map((entry, index) => (
          <PanelOption
            key={entry.id}
            ref={index === current ? activeRef : undefined}
            selected={index === current}
            keys={index < SHORTCUT_ROWS ? `⌘${index + 1}` : ""}
            // The second click of a double-click lands on the selected row and plays it.
            onClick={() => (index === current ? play(entry) : setSelected(index))}
          >
            <span className="grow-text">{entry.name}</span>
            {entry.id === music?.entry && <CurrentMarker />}
          </PanelOption>
        ))}
      </PanelList>
      <PanelFooter hints={hints(music, shown.length)} error={error} />
    </div>
  );
}
