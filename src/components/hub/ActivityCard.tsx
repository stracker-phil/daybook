import type { CSSProperties, KeyboardEvent } from "react";
import { Sparkles, Tag } from "lucide-react";
import type { DayActivityCard } from "../../api";
import { AccentDot } from "@burrow/ui";
import { accentColor } from "../Accent";

/** A project TimeTracker didn't list draws in graphite. */
const UNLISTED_COLOR = "graphite";
const UNLISTED_SHADE = 4;
const MINUTE_MS = 60_000;

/**
 * A recording or suggestion as TimeTracker's timesheet card: filled in the project's colour (suggestions on faded
 * stripes), the note as title, project and client, the tag and the duration; taller for longer ones. A click or ↵
 * shows the day in TimeTracker; hovering lists the spans.
 */
export function ActivityCard({ card, onOpen }: { card: DayActivityCard; onOpen: () => void }) {
  const color = card.color ?? UNLISTED_COLOR;
  const shade = card.shade ?? UNLISTED_SHADE;
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onOpen();
  };
  const classes = ["activity-card", card.suggestedBy && "suggested", card.running && "running"].filter(Boolean).join(" ");
  const style = { "--rec": accentColor(color, shade), "--card-minutes": Math.round(card.durationMs / MINUTE_MS) } as CSSProperties;
  return (
    <div className={classes} style={style} role="button" tabIndex={0} title={card.spans} aria-label={`${card.title}, ${card.duration}`} onClick={onOpen} onKeyDown={onKeyDown}>
      <span className="activity-card-title">{card.title}</span>
      {card.subtitle && (
        <span className="activity-card-subtitle">
          <AccentDot hue={color} color={accentColor(color, shade)} />
          {card.subtitle}
        </span>
      )}
      <span className="activity-card-foot">
        <span className="activity-card-meta">
          {card.suggestedBy && (
            <>
              <Sparkles size="0.846rem" aria-hidden="true" />
              <span className="activity-card-by">{card.suggestedBy}</span>
            </>
          )}
          {card.tag && (
            <>
              <Tag size="0.846rem" aria-hidden="true" />
              {card.tag}
            </>
          )}
          {card.spanCount > 1 && <span>{card.spanCount} times</span>}
        </span>
        <span className="activity-card-duration">{card.duration}</span>
      </span>
    </div>
  );
}
