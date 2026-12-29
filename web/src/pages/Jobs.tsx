import { useEffect, useMemo, useState, type FormEvent } from "react";
import { appIdFor, dismissJob, useStore, addLog } from "../lib/store";
import { deepMatch, matchAll, queueJob, scout, searchQueries } from "../lib/agents";
import { helperHealth } from "../lib/helper";
import { SOURCE_INFO } from "../lib/jobSources";
import { friendlyError, hasAi } from "../lib/ai";
import { Empty, JobSummary } from "../components/ui";
import type { JobSourceId } from "../lib/types";

export default function JobsPage() {
  const s = useStore((st) => st);
  const [query, setQuery] = useState(searchQueries()[0] ?? "");
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState<string>("");
  const [helperOn, setHelperOn] = useState(false);
  const [filter, setFilter] = useState({ min: 0, source: "all" as "all" | JobSourceId, remote: false, text: "" });
  const [limit, setLimit] = useState(30);

  useEffect(() => {
    void helperHealth().then((h) => setHelperOn(!!h));
    if (Object.keys(s.matches).length < Object.keys(s.jobs).length) matchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const search = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!query.trim()) return;
    setBusy(true);
    const jobs = await scout([query.trim()]);
    matchAll(jobs);
    setBusy(false);
  };

  const list = useMemo(() => {
    const dismissed = new Set(s.dismissedJobs);
    const t = filter.text.toLowerCase();
    return Object.values(s.jobs)
      .filter((j) => !dismissed.has(j.id))
      .filter((j) => filter.source === "all" || j.source === filter.source)
      .filter((j) => !filter.remote || j.remote)
      .filter((j) => !t || (j.title + " " + j.company + " " + j.location).toLowerCase().includes(t))
      .map((j) => ({ j, m: s.matches[j.id] }))
      .filter((x) => (x.m?.score ?? 0) >= filter.min)
      .sort((a, b) => (b.m?.score ?? 0) - (a.m?.score ?? 0));
  }, [s.jobs, s.matches, s.dismissedJobs, filter]);

  const prepare = async (jobId: string) => {
    setWorking(jobId);
    try {
      await queueJob(s.jobs[jobId]);
    } catch (e) {
      addLog("Writer", "error", friendlyError(e));
    }
    setWorking("");
  };

  const deep = async (jobId: string) => {
    setWorking(jobId);
    try {
      await deepMatch(s.jobs[jobId]);
    } catch (e) {
      alert(friendlyError(e));
    }
    setWorking("");
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Find Jobs</h1>
          <p className="muted">Search every source at once. Each job gets a match score against your profile.</p>
        </div>
      </div>

      <form className="card row" onSubmit={search}>
        <input style={{ flex: 1, minWidth: 220 }} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Job title or skill, e.g. “Laravel developer”" />
        <button className="btn primary" disabled={busy}>{busy ? "Searching…" : "🔎 Search all sources"}</button>
        <div className="small muted" style={{ width: "100%" }}>
          Sources: {s.preferences.sources.map((x) => SOURCE_INFO[x].label).join(", ")}.{" "}
          {!helperOn && s.preferences.sources.some((x) => SOURCE_INFO[x].needsHelper) && (
            <span>BD Jobs & LinkedIn need the <a href="#/help">Local Helper</a> (offline now).</span>
          )}
        </div>
      </form>

      <div className="card row">
        <input style={{ flex: 1, minWidth: 160 }} placeholder="Filter results…" value={filter.text} onChange={(e) => setFilter({ ...filter, text: e.target.value })} />
        <select style={{ width: "auto" }} value={filter.source} onChange={(e) => setFilter({ ...filter, source: e.target.value as typeof filter.source })}>
          <option value="all">All sources</option>
          {(Object.keys(SOURCE_INFO) as JobSourceId[]).map((id) => <option key={id} value={id}>{SOURCE_INFO[id].label}</option>)}
        </select>
        <select style={{ width: "auto" }} value={filter.min} onChange={(e) => setFilter({ ...filter, min: Number(e.target.value) })}>
          <option value={0}>Any score</option><option value={40}>40%+</option><option value={60}>60%+</option><option value={75}>75%+</option>
        </select>
        <label className="check"><input type="checkbox" checked={filter.remote} onChange={(e) => setFilter({ ...filter, remote: e.target.checked })} />Remote only</label>
        <span className="muted small">{list.length} jobs</span>
      </div>

      {list.length === 0 ? (
        <Empty icon="🔎" title="No jobs yet">Search above, or run the AI agents from the dashboard.</Empty>
      ) : (
        <>
          {list.slice(0, limit).map(({ j, m }) => {
            const app = s.applications[appIdFor(j.id)];
            return (
              <JobSummary key={j.id} job={j} match={m}>
                {hasAi() && !m?.ai && <button className="btn sm" disabled={working === j.id} onClick={() => void deep(j.id)}>🧠 AI score</button>}
                <button className="btn sm ghost" onClick={() => dismissJob(j.id)}>Hide</button>
                {app ? (
                  <a className="btn sm" href={app.status === "ready" ? "#/review" : "#/tracker"}>{app.status === "ready" ? "In review queue" : `Status: ${app.status}`}</a>
                ) : (
                  <button className="btn sm primary" disabled={working === j.id} onClick={() => void prepare(j.id)}>{working === j.id ? "Writing…" : "✍️ Prepare application"}</button>
                )}
              </JobSummary>
            );
          })}
          {list.length > limit && <div className="row" style={{ justifyContent: "center", marginTop: 14 }}><button className="btn" onClick={() => setLimit(limit + 30)}>Show more</button></div>}
        </>
      )}
    </>
  );
}
