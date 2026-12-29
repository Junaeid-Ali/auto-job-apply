import { useStore } from "../lib/store";
import { Icon, type IconName } from "./icons";
import type { AgentName } from "../lib/types";

export const TEAM: { name: AgentName; icon: IconName; does: string }[] = [
  { name: "Scout", icon: "search", does: "Finds jobs on every job site" },
  { name: "Matcher", icon: "sparkles", does: "Scores each job against your CV" },
  { name: "Writer", icon: "pencil", does: "Writes a cover letter for good matches" },
  { name: "Applier", icon: "send", does: "Sends the ones you approve" },
  { name: "Tracker", icon: "bell", does: "Reminds you to follow up" },
];

/** Shows which agent is working right now while a run is in progress. */
export function TeamProgress({ running }: { running: boolean }) {
  const latest = useStore((s) => s.logs[0]);
  const activeIdx = running ? TEAM.findIndex((t) => t.name === latest?.agent) : -1;
  return (
    <div className="team" aria-live="polite">
      {TEAM.map((t, i) => (
        <span key={t.name} className={`member ${i === activeIdx ? "active" : ""} ${running && activeIdx > i ? "done" : ""}`} title={t.does}>
          <Icon name={activeIdx > i && running ? "check" : t.icon} size={14} />
          {t.name}
        </span>
      ))}
    </div>
  );
}
