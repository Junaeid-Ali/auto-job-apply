import { useState } from "react";
import { setState, useStore } from "../lib/store";
import { isRunning, matchAll, runPipeline, scout, tracker } from "../lib/agents";
import { hasAi } from "../lib/ai";
import { timeAgo } from "../components/ui";
import type { AgentName } from "../lib/types";

const TEAM: { name: AgentName; icon: string; job: string }[] = [
  { name: "Scout", icon: "🔭", job: "Searches every job source for your keywords" },
  { name: "Matcher", icon: "🎯", job: "Scores each job 0–100 against your profile" },
  { name: "Writer", icon: "✍️", job: "Writes a tailored cover letter for good matches" },
  { name: "Applier", icon: "🚀", job: "Sends approved applications via the Local Helper" },
  { name: "Tracker", icon: "📌", job: "Reminds you to follow up after a week" },
];

export default function AgentsPage() {
  const logs = useStore((s) => s.logs);
  const prefs = useStore((s) => s.preferences);
  const last = useStore((s) => s.settings.lastAutopilotRun);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<AgentName | "all">("all");
  const recent = logs[0];
  const activeAgent = busy ? recent?.agent : undefined;

  const run = async (fn: () => Promise<unknown> | unknown) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const shown = logs.filter((l) => filter === "all" || l.agent === filter);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>AI Agents</h1>
          <p className="muted">A team of five agents does the job hunt for you. Run the whole team, or one agent at a time.</p>
        </div>
        <button className="btn primary" disabled={busy || isRunning()} onClick={() => void run(() => runPipeline("manual"))}>{busy ? "Working…" : "▶ Run full pipeline"}</button>
      </div>

      <div className="agents">
        {TEAM.map((a, i) => (
          <div key={a.name} className={`agent ${activeAgent === a.name ? "active" : ""}`}>
            <div className="ico">{a.icon}</div>
            <strong>{i + 1}. {a.name}</strong>
            <div className="small muted">{a.job}</div>
            {a.name === "Writer" && <div className="small" style={{ marginTop: 4 }}><span className={`badge ${hasAi() ? "good" : ""}`}>{hasAi() ? "Claude AI" : "Templates"}</span></div>}
          </div>
        ))}
      </div>

      <div className="grid cols-2" style={{ marginTop: 14 }}>
        <div className="card stack">
          <h2>Run one agent</h2>
          <div className="row">
            <button className="btn" disabled={busy} onClick={() => void run(async () => matchAll(await scout()))}>🔭 Scout + Match</button>
            <button className="btn" disabled={busy} onClick={() => void run(() => matchAll())}>🎯 Re-score all jobs</button>
            <button className="btn" disabled={busy} onClick={() => void run(tracker)}>📌 Check follow-ups</button>
          </div>
        </div>
        <div className="card stack">
          <h2>Autopilot</h2>
          <label className="check">
            <input type="checkbox" checked={prefs.autopilot} onChange={(e) => setState((s) => ({ ...s, preferences: { ...s.preferences, autopilot: e.target.checked } }))} />
            Run the full pipeline once a day
          </label>
          <div className="small muted">Last run: {last ? `${timeAgo(last)} (${new Date(last).toLocaleString()})` : "never"} · Threshold {prefs.minMatchScore}% · Limit {prefs.dailyApplyLimit}/day · {prefs.autoApproveAbove ? `auto-approve ≥ ${prefs.autoApproveAbove}%` : "review every application"}</div>
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="row between">
          <h2>Activity log</h2>
          <div className="row">
            <select style={{ width: "auto" }} value={filter} onChange={(e) => setFilter(e.target.value as AgentName | "all")}>
              <option value="all">All agents</option>
              {["Scout", "Matcher", "Writer", "Applier", "Tracker", "Assistant", "System"].map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <button className="btn sm ghost" onClick={() => setState((s) => ({ ...s, logs: [] }))}>Clear</button>
          </div>
        </div>
        {shown.length === 0 ? <p className="muted">No activity yet.</p> : (
          <div className="log">
            {shown.map((l) => (
              <div key={l.id} className={`l ${l.level}`}>
                <span className="muted">{timeAgo(l.at)}</span>
                <span className="a">{l.agent}</span>
                <span className="m">{l.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
