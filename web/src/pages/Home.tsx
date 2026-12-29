import { useEffect, useMemo, useState, type FormEvent } from "react";
import { setState, useStore } from "../lib/store";
import { isRunning, matchAll, runPipeline } from "../lib/agents";
import { helperHealth } from "../lib/helper";
import { hasAi } from "../lib/ai";
import { SOURCE_INFO } from "../lib/jobSources";
import { go } from "../lib/nav";
import { CvUpload } from "../components/CvUpload";
import { Icon, type IconName } from "../components/icons";
import { toast } from "../components/Toast";
import { TeamProgress } from "../components/Team";

async function findJobs(setBusy: (b: boolean) => void, after?: () => void) {
  setBusy(true);
  const r = await runPipeline("you clicked Find jobs");
  setBusy(false);
  if (!r) {
    toast("Something went wrong. Check Settings → Automation → Activity for details.", { kind: "bad", action: { label: "Open", href: "#/settings?tab=automation" } });
    return;
  }
  if (r.prepared > 0) toast(`Found ${r.found} jobs. ${r.prepared} good matches are ready for you to review.`, { action: { label: "Review", href: "#/applications" }, ms: 7000 });
  else toast(r.found ? `Found ${r.found} jobs. No new strong matches this time.` : "No jobs found. Try a different job title.", { kind: r.found ? "info" : "bad", action: { label: "See jobs", href: "#/jobs" } });
  after?.();
}

function FirstVisit() {
  const profile = useStore((s) => s.profile);
  const prefs = useStore((s) => s.preferences);
  const [title, setTitle] = useState(prefs.keywords.join(", "));
  const [where, setWhere] = useState(prefs.locations.join(", "));
  const [busy, setBusy] = useState(false);
  const hasCv = profile.skills.length > 0 || !!profile.resumeFileName;

  // When the CV fills in a suggested job title, show it
  useEffect(() => {
    if (!title && prefs.keywords.length) setTitle(prefs.keywords.join(", "));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.keywords]);

  const split = (v: string) => Array.from(new Set(v.split(",").map((x) => x.trim()).filter(Boolean)));
  const saveWhat = () => {
    setState((s) => ({ ...s, preferences: { ...s.preferences, keywords: split(title), locations: split(where) } }));
  };
  const hasWhat = split(title).length > 0;

  const go3 = async (e?: FormEvent) => {
    e?.preventDefault();
    saveWhat();
    matchAll();
    await findJobs(setBusy, () => go("jobs"));
  };

  return (
    <>
      <div className="card hero">
        <h1>Let's find you a job</h1>
        <p className="muted" style={{ maxWidth: 620 }}>
          Upload your CV and tell us what you're looking for. AutoApply searches job sites for you, picks the best matches and writes the cover letters. You check each one before it's sent.
        </p>
      </div>

      <div className="steps-grid">
        <div className={`card step ${hasCv ? "done" : "current"}`}>
          <div className="num">{hasCv ? <Icon name="check" size={16} /> : 1}</div>
          <h2>Upload your CV</h2>
          {hasCv ? (
            <div className="stack" style={{ gap: 8 }}>
              <p className="small muted" style={{ margin: 0 }}>
                {profile.name ? <strong style={{ color: "var(--text)" }}>{profile.name}</strong> : "Your CV"} · {profile.skills.length} skills found
              </p>
              <div className="row">
                <a href="#/profile" className="btn sm">Check details</a>
                <CvUploadLink />
              </div>
            </div>
          ) : (
            <>
              <p className="small muted">We read your skills and experience from it. PDF or Word.</p>
              <CvUpload compact label="Choose file" hint="or drag it here" />
              <p className="tiny muted" style={{ marginTop: 8 }}>LinkedIn or BD Jobs profile? <a href="#/profile">Import it on your Profile</a>.</p>
            </>
          )}
        </div>

        <form className={`card step ${hasWhat ? "done" : hasCv ? "current" : ""}`} onSubmit={(e) => { e.preventDefault(); saveWhat(); }}>
          <div className="num">{hasWhat ? <Icon name="check" size={16} /> : 2}</div>
          <h2>What job do you want?</h2>
          <div className="stack" style={{ gap: 8 }}>
            <input value={title} onChange={(e) => setTitle(e.target.value)} onBlur={saveWhat} placeholder="e.g. Accountant, React developer" aria-label="Job title" />
            <input value={where} onChange={(e) => setWhere(e.target.value)} onBlur={saveWhat} placeholder="Where? e.g. Dhaka, Remote (optional)" aria-label="Location" />
          </div>
        </form>

        <div className={`card step ${hasCv || hasWhat ? "current" : "locked"}`}>
          <div className="num">3</div>
          <h2>Find jobs</h2>
          <p className="small muted">Takes about a minute. You'll see every match before anything is sent.</p>
          <button className="btn primary lg" style={{ width: "100%" }} disabled={busy || isRunning() || (!hasCv && !hasWhat)} onClick={() => void go3()}>
            {busy ? <><span className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} />Searching…</> : <><Icon name="search" />Find jobs for me</>}
          </button>
          {busy && <TeamProgress running />}
        </div>
      </div>

      <p className="small muted" style={{ marginTop: 18, display: "flex", gap: 8, alignItems: "center" }}>
        <Icon name="lock" size={15} /> No sign-up. Your CV and data stay in this browser.
      </p>
    </>
  );
}

/** Small "Upload a new one" link that opens the file picker. */
function CvUploadLink() {
  const [show, setShow] = useState(false);
  if (!show) return <button className="linkbtn small" onClick={() => setShow(true)}>Upload a different CV</button>;
  return <div style={{ width: "100%" }}><CvUpload compact label="Choose file" onDone={() => setShow(false)} /></div>;
}

function NextUp({ icon, title, text, to, cta }: { icon: IconName; title: string; text: string; to: string; cta: string }) {
  return (
    <a className="card big-action" href={to} style={{ color: "inherit", textDecoration: "none" }}>
      <div className="ico"><Icon name={icon} size={22} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h3 style={{ margin: 0 }}>{title}</h3>
        <div className="small muted">{text}</div>
      </div>
      <span className="btn sm primary hide-mobile">{cta}<Icon name="arrowRight" size={15} /></span>
      <Icon name="chevronRight" className="muted" style={{ flex: "none" }} />
    </a>
  );
}

function Dashboard() {
  const profile = useStore((s) => s.profile);
  const applications = useStore((s) => s.applications);
  const jobs = useStore((s) => s.jobs);
  const matches = useStore((s) => s.matches);
  const prefs = useStore((s) => s.preferences);
  const [busy, setBusy] = useState(false);
  const [helperOn, setHelperOn] = useState<boolean | null>(null);

  useEffect(() => {
    void helperHealth().then((h) => setHelperOn(!!h));
  }, []);

  const apps = Object.values(applications);
  const toReview = apps.filter((a) => a.status === "ready").length;
  const toSend = apps.filter((a) => a.status === "approved").length;
  const sent = apps.filter((a) => ["applied", "viewed", "interview", "offer", "rejected"].includes(a.status));
  const heard = sent.filter((a) => ["viewed", "interview", "offer"].includes(a.status)).length;
  const interviews = sent.filter((a) => a.status === "interview" || a.status === "offer").length;
  const followUps = sent.filter((a) => a.status === "applied" && a.followUpDue && new Date(a.followUpDue) < new Date()).length;
  const goodJobs = Object.values(matches).filter((m) => m.score >= prefs.minMatchScore).length;

  const weeks = useMemo(() => {
    const out: { label: string; n: number }[] = [];
    const now = new Date();
    for (let i = 7; i >= 0; i--) {
      const start = new Date(now);
      start.setDate(now.getDate() - now.getDay() - i * 7);
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setDate(start.getDate() + 7);
      out.push({ label: `${start.getDate()}/${start.getMonth() + 1}`, n: sent.filter((a) => a.appliedAt && new Date(a.appliedAt) >= start && new Date(a.appliedAt) < end).length });
    }
    return out;
  }, [sent]);
  const maxWeek = Math.max(1, ...weeks.map((w) => w.n));

  const skills = useMemo(() => {
    const have: Record<string, number> = {};
    const learn: Record<string, number> = {};
    for (const m of Object.values(matches)) {
      if (m.score >= prefs.minMatchScore) for (const k of m.matchedSkills) have[k] = (have[k] ?? 0) + 1;
      if (m.score >= 40) for (const k of m.missingSkills) learn[k] = (learn[k] ?? 0) + 1;
    }
    const top = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 6);
    return { have: top(have), learn: top(learn) };
  }, [matches, prefs.minMatchScore]);

  const needsHelper = prefs.sources.some((x) => SOURCE_INFO[x].needsHelper);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{profile.name ? `Hi, ${profile.name.split(" ")[0]}` : "Welcome back"}</h1>
          <p className="muted">Looking for: {prefs.keywords.length ? prefs.keywords.join(", ") : profile.headline || "jobs that match your CV"}{prefs.locations.length ? ` in ${prefs.locations.join(", ")}` : ""} · <a href="#/profile">change</a></p>
        </div>
        <button className="btn primary lg" disabled={busy || isRunning()} onClick={() => void findJobs(setBusy)}>
          {busy ? <><span className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} />Searching…</> : <><Icon name="refresh" />Find new jobs</>}
        </button>
      </div>
      {busy && <div className="card" style={{ marginBottom: 14 }}><div className="small" style={{ fontWeight: 600 }}>Your AI team is working…</div><TeamProgress running /></div>}

      <h2>Next up</h2>
      <div className="stack" style={{ gap: 10 }}>
        {toReview > 0 && <NextUp icon="inbox" title={`${toReview} application${toReview > 1 ? "s" : ""} to review`} text="Cover letters are written. Check them and approve." to="#/applications?tab=review" cta="Review" />}
        {toSend > 0 && <NextUp icon="send" title={`${toSend} approved, not sent yet`} text={helperOn ? "Send them with the Desktop Helper." : "Open each job and paste your cover letter."} to="#/applications?tab=send" cta="Send" />}
        {followUps > 0 && <NextUp icon="bell" title={`${followUps} need a follow-up`} text="Sent over a week ago with no reply. A short, polite message helps." to="#/applications?tab=sent" cta="See them" />}
        {toReview + toSend + followUps === 0 && (
          goodJobs > 0
            ? <NextUp icon="search" title={`${goodJobs} good matches found`} text="Pick the ones you like and click Apply." to="#/jobs" cta="Browse" />
            : <div className="card row"><Icon name="check" className="muted" /><span className="muted">You're all caught up. Click <strong>Find new jobs</strong> to look again.</span></div>
        )}
      </div>

      <div className="grid cols-4" style={{ marginTop: 18 }}>
        <a className="card stat" href="#/jobs" style={{ color: "inherit", textDecoration: "none" }}><span className="num">{Object.keys(jobs).length}</span><span className="lbl">Jobs found</span></a>
        <a className="card stat" href="#/applications?tab=sent" style={{ color: "inherit", textDecoration: "none" }}><span className="num">{sent.length}</span><span className="lbl">Applications sent</span></a>
        <div className="card stat"><span className="num">{interviews}</span><span className="lbl">Interviews &amp; offers</span></div>
        <div className="card stat"><span className="num">{sent.length ? Math.round((heard / sent.length) * 100) : 0}%</span><span className="lbl">Heard back</span></div>
      </div>

      {(!hasAi() || (needsHelper && helperOn === false)) && (
        <div className="card" style={{ marginTop: 18 }}>
          <h3>Optional extras</h3>
          <div className="stack" style={{ gap: 8, marginTop: 6 }}>
            {!hasAi() && <a href="#/settings?tab=ai" className="extra-link"><Icon name="sparkles" className="muted" /><span><strong>Smarter cover letters:</strong> add a Claude AI key</span><Icon name="chevronRight" size={16} className="muted" /></a>}
            {needsHelper && helperOn === false && <a href="#/settings?tab=helper" className="extra-link"><Icon name="monitor" className="muted" /><span><strong>BD Jobs, LinkedIn &amp; auto-send:</strong> set up the Desktop Helper</span><Icon name="chevronRight" size={16} className="muted" /></a>}
          </div>
        </div>
      )}

      <details className="more" style={{ marginTop: 18 }}>
        <summary>Your progress and skill tips <Icon name="chevronDown" size={16} /></summary>
        <div className="grid cols-2" style={{ marginTop: 12 }}>
          <div className="card">
            <h3>Applications per week</h3>
            <div className="bars" style={{ marginTop: 26 }}>
              {weeks.map((w) => <div key={w.label} className="b" style={{ height: `${(w.n / maxWeek) * 100}%` }}><span>{w.n || ""}</span></div>)}
            </div>
            <div className="bar-labels">{weeks.map((w) => <span key={w.label}>{w.label}</span>)}</div>
          </div>
          <div className="card">
            <h3>Skills</h3>
            {skills.have.length + skills.learn.length === 0 ? (
              <p className="muted small">Find some jobs first to see which skills employers want.</p>
            ) : (
              <div className="grid cols-2" style={{ gap: 18 }}>
                <SkillBars title="Your skills employers want" rows={skills.have} />
                <SkillBars title="Learn these for more jobs" rows={skills.learn} warn />
              </div>
            )}
          </div>
        </div>
      </details>
    </>
  );
}

function SkillBars({ title, rows, warn }: { title: string; rows: [string, number][]; warn?: boolean }) {
  return (
    <div>
      <div className="small muted" style={{ marginBottom: 6 }}>{title}</div>
      {rows.map(([k, n]) => (
        <div key={k} style={{ marginBottom: 6 }}>
          <div className="row between small"><span>{k}</span><span className="muted">{n} jobs</span></div>
          <div className="hbar"><div style={{ width: `${(n / rows[0][1]) * 100}%`, background: warn ? "var(--warn)" : undefined }} /></div>
        </div>
      ))}
    </div>
  );
}

export default function HomePage() {
  const ready = useStore((s) => (s.profile.skills.length > 0 || !!s.profile.resumeFileName) && s.preferences.keywords.length > 0);
  const hasJobs = useStore((s) => Object.keys(s.jobs).length > 0 || Object.keys(s.applications).length > 0);
  // Decided once per visit, so the page doesn't switch layouts in the middle of the first search
  const [setUp] = useState(ready && hasJobs);
  return setUp ? <Dashboard /> : <FirstVisit />;
}
