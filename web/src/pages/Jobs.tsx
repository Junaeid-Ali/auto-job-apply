import { useEffect, useMemo, useState, type FormEvent } from "react";
import { appIdFor, dismissJob, getState, useStore } from "../lib/store";
import { deepMatch, matchAll, queueJob, scout, searchQueries } from "../lib/agents";
import { helperHealth } from "../lib/helper";
import { SOURCE_INFO } from "../lib/jobSources";
import { friendlyError, hasAi } from "../lib/ai";
import { Empty, JobCard, JobSkeleton } from "../components/ui";
import { Icon } from "../components/icons";
import { toast } from "../components/Toast";
import type { AppStatus } from "../lib/types";

const STATUS_LABEL: Partial<Record<AppStatus, string>> = {
  ready: "To review",
  approved: "To send",
  applied: "Sent",
  viewed: "Viewed",
  interview: "Interview",
  offer: "Offer",
  rejected: "Not selected",
  skipped: "Skipped",
};

export default function JobsPage() {
  const jobs = useStore((s) => s.jobs);
  const matches = useStore((s) => s.matches);
  const dismissedJobs = useStore((s) => s.dismissedJobs);
  const applications = useStore((s) => s.applications);
  const prefs = useStore((s) => s.preferences);
  const [query, setQuery] = useState(() => searchQueries()[0] ?? "");
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState("");
  const [helperOn, setHelperOn] = useState(true);
  const [remote, setRemote] = useState(false);
  const [goodOnly, setGoodOnly] = useState(false);
  const [lastSearch, setLastSearch] = useState<{ q: string; ids: Set<string> } | null>(null);
  const [limit, setLimit] = useState(20);

  useEffect(() => {
    void helperHealth().then((h) => setHelperOn(!!h));
    const s = getState();
    if (Object.keys(s.matches).length < Object.keys(s.jobs).length) matchAll();
  }, []);

  const search = async (e?: FormEvent) => {
    e?.preventDefault();
    const q = query.trim();
    if (!q) return;
    setBusy(true);
    setLimit(20);
    try {
      const found = await scout([q]);
      matchAll(found);
      setLastSearch({ q, ids: new Set(found.map((j) => j.id)) });
      toast(found.length ? `Found ${found.length} jobs for “${q}”` : `No jobs found for “${q}”. Try a shorter or different title.`, { kind: found.length ? "good" : "bad" });
    } catch (err) {
      toast(friendlyError(err), { kind: "bad" });
    }
    setBusy(false);
  };

  const list = useMemo(() => {
    const hidden = new Set(dismissedJobs);
    return Object.values(jobs)
      .filter((j) => !hidden.has(j.id))
      .filter((j) => !lastSearch || lastSearch.ids.has(j.id))
      .filter((j) => !remote || j.remote)
      .map((j) => ({ j, m: matches[j.id] }))
      .filter((x) => !goodOnly || (x.m?.score ?? 0) >= prefs.minMatchScore)
      .sort((a, b) => (b.m?.score ?? 0) - (a.m?.score ?? 0));
  }, [jobs, matches, dismissedJobs, lastSearch, remote, goodOnly, prefs.minMatchScore]);

  const apply = async (jobId: string) => {
    setWorking(jobId);
    try {
      await queueJob(getState().jobs[jobId]);
      toast("Cover letter written. Check it and send it from Applications.", { action: { label: "Open", href: "#/applications?tab=review" }, ms: 6000 });
    } catch (e) {
      toast(friendlyError(e), { kind: "bad" });
    }
    setWorking("");
  };

  const aiCheck = async (jobId: string) => {
    setWorking(jobId);
    try {
      const m = await deepMatch(getState().jobs[jobId]);
      toast(`AI says it's a ${m.score}% match`, { kind: "info" });
    } catch (e) {
      toast(friendlyError(e), { kind: "bad" });
    }
    setWorking("");
  };

  const missingHelper = !helperOn && prefs.sources.some((x) => SOURCE_INFO[x].needsHelper);
  const noTarget = !query && searchQueries().length === 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Jobs</h1>
          <p className="muted">Best matches for you are at the top. Click a job title to read more.</p>
        </div>
      </div>

      <form className="searchbar" onSubmit={search} role="search">
        <div className="input-wrap">
          <Icon name="search" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Job title or skill, e.g. Accountant" aria-label="Job title or skill" />
        </div>
        <button className="btn primary" disabled={busy || !query.trim()}>{busy ? "Searching…" : "Search"}</button>
      </form>

      <div className="row" style={{ margin: "12px 0 16px", gap: 8 }}>
        <button type="button" className={`toggle-chip ${remote ? "on" : ""}`} aria-pressed={remote} onClick={() => setRemote(!remote)}>
          {remote && <Icon name="check" size={14} />}Remote only
        </button>
        <button type="button" className={`toggle-chip ${goodOnly ? "on" : ""}`} aria-pressed={goodOnly} onClick={() => setGoodOnly(!goodOnly)}>
          {goodOnly && <Icon name="check" size={14} />}Good matches only ({prefs.minMatchScore}%+)
        </button>
        {lastSearch && (
          <button type="button" className="toggle-chip on" onClick={() => setLastSearch(null)} title="Show all saved jobs">
            Results for “{lastSearch.q}” <Icon name="x" size={14} />
          </button>
        )}
        <span className="spacer" />
        <span className="small muted">{list.length} jobs</span>
      </div>

      {missingHelper && (
        <p className="small muted" style={{ marginTop: -6, display: "flex", gap: 6, alignItems: "center" }}>
          <Icon name="monitor" size={15} style={{ flex: "none" }} /><span>Searching {prefs.sources.filter((x) => !SOURCE_INFO[x].needsHelper).map((x) => SOURCE_INFO[x].label).join(", ")}. For BD Jobs and LinkedIn, <a href="#/settings?tab=helper">set up the Desktop Helper</a>.</span>
        </p>
      )}

      {busy ? (
        <JobSkeleton n={5} />
      ) : list.length === 0 ? (
        Object.keys(jobs).length === 0 ? (
          <Empty icon="search" title={noTarget ? "What job are you looking for?" : "Search for jobs"}>
            {noTarget ? <>Type a job title above, or <a href="#/home">upload your CV</a> so we can suggest jobs for you.</> : "Type a job title above and press Search."}
          </Empty>
        ) : (
          <Empty icon="search" title="No jobs match these filters">
            <button className="linkbtn" onClick={() => { setRemote(false); setGoodOnly(false); setLastSearch(null); }}>Clear filters</button>
          </Empty>
        )
      ) : (
        <>
          {list.slice(0, limit).map(({ j, m }) => {
            const app = applications[appIdFor(j.id)];
            const isBusy = working === j.id;
            return (
              <JobCard
                key={j.id}
                job={j}
                match={m}
                actions={
                  <>
                    <button className="btn ghost icon" title="Not interested" aria-label={`Hide ${j.title}`} onClick={() => { dismissJob(j.id); toast("Hidden. You won't see this job again.", { kind: "info" }); }}>
                      <Icon name="eyeOff" />
                    </button>
                    {app ? (
                      <a className="btn sm" href={`#/applications?tab=${app.status === "ready" ? "review" : app.status === "approved" ? "send" : "sent"}`}>
                        {app.status !== "ready" && app.status !== "approved" && <Icon name="check" size={15} />}
                        {STATUS_LABEL[app.status] ?? app.status}
                      </a>
                    ) : (
                      <button className="btn sm primary" disabled={isBusy} onClick={() => void apply(j.id)}>{isBusy ? "Writing…" : "Apply"}</button>
                    )}
                  </>
                }
              >
                {hasAi() && !m?.ai && (
                  <button className="btn sm" disabled={isBusy} onClick={() => void aiCheck(j.id)}><Icon name="sparkles" size={15} />Ask AI how well I match</button>
                )}
              </JobCard>
            );
          })}
          {list.length > limit && (
            <div className="row" style={{ justifyContent: "center", marginTop: 14 }}>
              <button className="btn" onClick={() => setLimit(limit + 20)}>Show more ({list.length - limit} left)</button>
            </div>
          )}
        </>
      )}
    </>
  );
}
