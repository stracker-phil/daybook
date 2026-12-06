import { PopUpButton } from "@burrow/ui";
import type { Context, ContextMusic, MusicEntry, OnCall } from "../../api";
import { entryLabel } from "../../lib/music";
import { Row, Switch } from "./controls";
import { CommitInput } from "./fields";

const ON_CALL: { value: OnCall; label: string }[] = [
  { value: "nothing", label: "Keep playing" },
  { value: "pause", label: "Pause" },
  { value: "lower", label: "Lower the volume" },
];

/** What Daybook does with the music by itself while this context is active; Break and the workday need the Status feature. */
export function ContextMusicFields({ context, entries, onChange }: { context: Context; entries: MusicEntry[]; onChange: (patch: Partial<Context>) => void }) {
  const music = context.music;
  const patch = (changes: Partial<ContextMusic>) => onChange({ music: { ...music, ...changes } });
  const withStatus = context.features.includes("status");
  if (entries.length === 0) {
    return (
      <Row anchor="context-music-fields.music" label="Music" description="Add a playlist at Music to set what happens to it during calls and breaks.">
        <span className="o3">Not set up</span>
      </Row>
    );
  }
  return (
    <>
      <Row anchor="context-music-fields.music-during-a-call" label="Music during a call" description="Calls are noticed within 15 seconds. The volume is Music’s own, not the Mac’s, and returns to what it was after the call.">
        <div className="settings-input">
          {music.onCall === "lower" && (
            <>
              <span className="muted">to</span>
              <CommitInput
                label="Volume during a call in percent"
                className="number music-call-volume"
                value={String(music.callVolume)}
                onCommit={(text) => {
                  const volume = Number(text);
                  if (text && volume >= 0 && volume <= 100) patch({ callVolume: Math.round(volume) });
                }}
              />
              <span className="muted">%</span>
            </>
          )}
          <PopUpButton aria-label="Music during a call" value={music.onCall} options={ON_CALL} onChange={(onCall) => patch({ onCall })} />
        </div>
      </Row>
      {withStatus && <Switch anchor="context-music-fields.pause-music-on-break-and-done-for-today" label="Pause music on Break and Done for today" checked={music.pauseWhenAway} onChange={(pauseWhenAway) => patch({ pauseWhenAway })} />}
      <Switch anchor="context-music-fields.resume-music-when-back" label="Resume music when back" description="Only music Daybook paused, once the call or the break is over." checked={music.resume} onChange={(resume) => patch({ resume })} />
      {withStatus && (
        <Row anchor="context-music-fields.start-music-with-the-workday" label="Start music with the workday" description="Played with the day’s first Working, unless music already plays.">
          <PopUpButton
            aria-label="Start music with the workday"
            value={music.startWith}
            options={[{ value: "", label: "Nothing" }, ...entries.filter((entry) => entry.id).map((entry) => ({ value: entry.id, label: entryLabel(entry) }))]}
            onChange={(startWith) => patch({ startWith })}
          />
        </Row>
      )}
    </>
  );
}
