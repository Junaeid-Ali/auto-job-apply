import { setState, useStore } from "../lib/store";
import { matchAll } from "../lib/agents";
import { SOURCE_INFO } from "../lib/jobSources";
import { ChipInput } from "../components/ui";
import type { JobSourceId, Preferences } from "../lib/types";

export default function PreferencesPage() {
  const p = useStore((s) => s.preferences);
  const update = (patch: Partial<Preferences>) => {
    setState((s) => ({ ...s, preferences: { ...s.preferences, ...patch } }));
    matchAll();
  };
  const toggleSource = (id: JobSourceId) => update({ sources: p.sources.includes(id) ? p.sources.filter((x) => x !== id) : [...p.sources, id] });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Job Preferences</h1>
          <p className="muted">Tell the agents exactly what you want, so they skip jobs that don't fit and don't spam employers.</p>
        </div>
      </div>

      <div className="grid cols-2">
        <div className="card stack">
          <h2>What jobs?</h2>
          <label className="field">Job titles / keywords <span className="hint">The Scout agent searches for each one, e.g. “React Developer”, “Accountant”.</span>
            <ChipInput value={p.keywords} onChange={(keywords) => update({ keywords })} placeholder="Add a keyword and press Enter" />
          </label>
          <label className="field">Locations <span className="hint">e.g. Dhaka, Chattogram, Remote</span>
            <ChipInput value={p.locations} onChange={(locations) => update({ locations })} />
          </label>
          <div className="grid cols-2">
            <label className="field">Work mode
              <select value={p.workMode} onChange={(e) => update({ workMode: e.target.value as Preferences["workMode"] })}>
                <option value="any">Any</option><option value="remote">Remote only</option><option value="onsite">On-site</option><option value="hybrid">Hybrid</option>
              </select>
            </label>
            <label className="field">Job type
              <select value={p.jobType} onChange={(e) => update({ jobType: e.target.value as Preferences["jobType"] })}>
                <option value="any">Any</option><option value="full-time">Full-time</option><option value="part-time">Part-time</option><option value="contract">Contract</option><option value="internship">Internship</option>
              </select>
            </label>
          </div>
          <label className="field">Minimum salary (optional, per month in BDT or your currency)
            <input type="number" min={0} value={p.minSalary || ""} placeholder="0 = no minimum" onChange={(e) => update({ minSalary: Number(e.target.value) || 0 })} />
          </label>
          <label className="field">Companies to avoid
            <ChipInput value={p.blockedCompanies} onChange={(blockedCompanies) => update({ blockedCompanies })} placeholder="Company name" />
          </label>
        </div>

        <div className="stack">
          <div className="card stack">
            <h2>Quality & safety</h2>
            <label className="field">Minimum match score: {p.minMatchScore}% <span className="hint">Only jobs at or above this score are prepared for you.</span>
              <input type="range" min={20} max={95} step={5} value={p.minMatchScore} onChange={(e) => update({ minMatchScore: Number(e.target.value) })} />
            </label>
            <label className="field">Daily application limit: {p.dailyApplyLimit} <span className="hint">Keeps your accounts safe and your applications high quality.</span>
              <input type="range" min={1} max={50} value={p.dailyApplyLimit} onChange={(e) => update({ dailyApplyLimit: Number(e.target.value) })} />
            </label>
            <label className="field">Auto-approve above: {p.autoApproveAbove ? `${p.autoApproveAbove}%` : "Off (always review)"}
              <span className="hint">Jobs scoring this high skip the review queue. Off is recommended.</span>
              <input type="range" min={0} max={100} step={5} value={p.autoApproveAbove} onChange={(e) => update({ autoApproveAbove: Number(e.target.value) < 70 ? 0 : Number(e.target.value) })} />
            </label>
          </div>

          <div className="card stack">
            <h2>Job sources</h2>
            {(Object.keys(SOURCE_INFO) as JobSourceId[]).map((id) => (
              <label key={id} className="check">
                <input type="checkbox" checked={p.sources.includes(id)} onChange={() => toggleSource(id)} />
                {SOURCE_INFO[id].label}
                {SOURCE_INFO[id].needsHelper && <span className="badge">needs Local Helper</span>}
              </label>
            ))}
          </div>

          <div className="card stack">
            <h2>Autopilot</h2>
            <label className="check">
              <input type="checkbox" checked={p.autopilot} onChange={(e) => update({ autopilot: e.target.checked })} />
              Run the agents automatically once a day
            </label>
            <p className="small muted">Runs while this website is open in a tab. New matches go to the review queue, and you get a browser notification if notifications are on (Settings).</p>
          </div>
        </div>
      </div>
    </>
  );
}
