import type { HubView } from "../../api";
import { ActivityCard } from "./ActivityCard";
import { showInTimeTracker } from "./TimeTrackerButton";
import { useActivityDay } from "./useActivityDay";

function NotRunning({ hub }: { hub: HubView }) {
  return (
    <div className="activity-state">
      <p className="o3">TimeTracker isn't running</p>
      <button type="button" className="btn" onClick={() => showInTimeTracker(hub.timetracker)}>
        Open TimeTracker
      </button>
    </div>
  );
}

/** The inspector's Activity tab: TimeTracker's day as its timesheet shows it, read-only; a card opens the day there. */
export function ActivityTab({ hub }: { hub: HubView }) {
  const { data } = useActivityDay(hub.day);
  if (data?.state === "notRunning") return <NotRunning hub={hub} />;
  const day = data?.activity;
  // Kept data of another day must not show while the new day loads.
  if (!day || day.day !== hub.day) return null;
  const open = () => showInTimeTracker(hub.timetracker);
  return (
    <div className="activity">
      <div className="activity-head">
        <span className="activity-label">Recorded</span>
        <span className="activity-total">{day.total}</span>
      </div>
      {day.empty && <p className="activity-empty o3">{day.empty}</p>}
      <div className="activity-cards">
        {day.cards.map((card) => (
          <ActivityCard key={card.id} card={card} onOpen={open} />
        ))}
      </div>
    </div>
  );
}
