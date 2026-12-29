import { useEffect, useMemo, useState } from "react";
import { useStore, appliedToday } from "../lib/store";
import { runPipeline, isRunning } from "../lib/agents";
import { helperHealth } from "../lib/helper";
import { hasAi } from "../lib/ai";
import { go } from "../lib/nav";
import { timeAgo } from "../components/ui";

export default function Dashboard() {
  const s = useStore((st) => st);
  const [helperOn, setHelperOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void helperHealth().then((h) => setHelperOn(!!h));
  }, []);

  const apps = Object.values(s.applications);
  const applied = apps.filter((a) => ["applied", "viewed", "interview", "offer", "rejected"].includes(a.status));
  const responses = apps.filter((a) => ["viewed", "interview", "offer"].includes(a.status)).length;
  const interviews = apps.filter((a) => a.status === "interview" || a.status === "offer").length;
  const queue = apps.filter((a) => a.status === "ready").length;
  const replyRate = applied.length ? Math.round((responses / applied.length) * 100) : 0;

  // applications per week, last 8 weeks
  const weeks = useMemo(() => {
    const out: { label: string; n: number }[] = [];
    const now = new Date();
    for (let i = 7; i >= 0; i--) {
      const start = new Date(now);
      start.setDate(now.getDate() - now.getDay() - i * 7);
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setDate(start.getDate() + 7);
      out.push({
        label: `${start.getDate()}/${start.getMonth() + 1}`,
        n: applied.filter((a) => a.appliedAt && new Date(a.appliedAt) >= start && new Date(a.appliedAt) < end).length,
      });
    }
    return out;
  }, [applied]);
  const maxWeek = Math.max(1, ...weeks.map((w) => w.n));

  // which skills appear most in your good matches
  const topSkills = useMemo(() => {
    const count: Record<string, number> = {};
    for (const m of Object.values(s.matches)) if (m.score >= s.preferences.minMatchScore) for (const k of m.matchedSkills) count[k] = (count[k] ?? 0) + 1;
    const missing: Record<string, number> = {};
    for (const m of Object.values(s.matches)) if (m.score >= 40) for (const k of m.missingSkills) missing[k] = (missing[k] ?? 0) + 1;
    const sort = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 6);
    return { have: sort(count), learn: sort(missing) };
  }, [s.matches, s.preferences.minMatchScore]);

  const steps = [
    { done: s.profile.skills.length > 0, label: "Upload your resume or LinkedIn / BD Jobs profile", to: "profile" },
    { done: s.preferences.keywords.length > 0, label: "Set the jobs you want (keywords, location, salary)", to: "preferences" },
    { done: hasAi(), label: "Optional: add a Claude API key for AI cover letters & chat", to: "settings" },
    { done: !!helperOn, label: "Optional: start the Local Helper for BD Jobs, LinkedIn & auto-apply", to: "help" },
    { done: Object.keys(s.jobs).length > 0, label: "Run the AI agents to find and prepare jobs", to: "agents" },
  ];
  const allDone = steps.filter((x) => x.done).length;

  const run = async () => {
    setBusy(true);
    await runPipeline("dashboard");
    setBusy(false);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{s.profile.name ? `Hi, ${s.profile.name.split(" ")[0]} 👋` : "Welcome to AutoApply 👋"}</h1>
          <p className="muted">Your AI job hunting team: it finds jobs, scores them, writes cover letters and applies after you approve.</p>
        </div>
        <button className="btn primary" disabled={busy || isRunning()} onClick={run}>{busy ? "Agents working…" : "▶ Run agents now"}</button>
      </div>

      {allDone < steps.length && (
        <div className="card">
          <div className="row between"><h2>Get started</h2><span className="badge accent">{allDone}/{steps.length} done</span></div>
          <ol className="steps" style={{ marginTop: 10 }}>
            {steps.map((st) => (
              <li key={st.label} className={st.done ? "done" : ""}>
                <a href={`#/${st.to}`}>{st.label}</a>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="grid cols-4" style={{ marginTop: 14 }}>
        <div className="card stat"><span className="num">{Object.keys(s.jobs).length}</span><span className="lbl">Jobs found</span></div>
        <div className="card stat" style={{ cursor: "pointer" }} onClick={() => go("review")}><span className="num">{queue}</span><span className="lbl">Waiting for review</span></div>
        <div className="card stat"><span className="num">{applied.length}</span><span className="lbl">Applied ({appliedToday(s)}/{s.preferences.dailyApplyLimit} today)</span></div>
        <div className="card stat"><span className="num">{interviews}</span><span className="lbl">Interviews & offers</span></div>
        <div className="card stat"><span className="num">{replyRate}%</span><span className="lbl">Reply rate</span></div>
      </div>

      <div className="grid cols-2" style={{ marginTop: 14 }}>
        <div className="card">
          <h2>Applications per week</h2>
          <div className="bars" style={{ marginTop: 26 }}>
            {weeks.map((w) => (
              <div key={w.label} className="b" style={{ height: `${(w.n / maxWeek) * 100}%` }}><span>{w.n || ""}</span></div>
            ))}
          </div>
          <div className="bar-labels">{weeks.map((w) => <span key={w.label}>{w.label}</span>)}</div>
        </div>
        <div className="card">
          <h2>Skills insight</h2>
          {topSkills.have.length === 0 && topSkills.learn.length === 0 ? (
            <p className="muted">Run the agents to see which of your skills get the most matches.</p>
          ) : (
            <div className="grid cols-2" style={{ gap: 18 }}>
              <div>
                <div className="small muted" style={{ marginBottom: 6 }}>Your skills employers want most</div>
                {topSkills.have.map(([k, n]) => (
                  <div key={k} style={{ marginBottom: 6 }}>
                    <div className="row between small"><span>{k}</span><span className="muted">{n}</span></div>
                    <div className="hbar"><div style={{ width: `${(n / topSkills.have[0][1]) * 100}%` }} /></div>
                  </div>
                ))}
              </div>
              <div>
                <div className="small muted" style={{ marginBottom: 6 }}>Learn these to unlock more jobs</div>
                {topSkills.learn.map(([k, n]) => (
                  <div key={k} style={{ marginBottom: 6 }}>
                    <div className="row between small"><span>{k}</span><span className="muted">{n} jobs</span></div>
                    <div className="hbar"><div style={{ width: `${(n / topSkills.learn[0][1]) * 100}%`, background: "var(--warn)" }} /></div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <div className="row between"><h2>Recent agent activity</h2><a href="#/agents" className="small">See all</a></div>
        {s.logs.length === 0 ? (
          <p className="muted">Nothing yet. Click “Run agents now”.</p>
        ) : (
          <div className="log">
            {s.logs.slice(0, 8).map((l) => (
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
