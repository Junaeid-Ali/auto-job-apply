import { useEffect, useState } from "react";
import { updateApplication, useStore } from "../lib/store";
import { applyOne, openForManualApply, writeLetter } from "../lib/agents";
import { helperHealth } from "../lib/helper";
import { hasAi } from "../lib/ai";
import { Empty, JobSummary } from "../components/ui";
import type { Application } from "../lib/types";

function ReviewItem({ app, autoSubmit, onMessage }: { app: Application; autoSubmit: boolean; onMessage: (m: string) => void }) {
  const [busy, setBusy] = useState("");
  const [letter, setLetter] = useState(app.coverLetter);
  const dirty = letter !== app.coverLetter;

  const regenerate = async () => {
    setBusy("Writing a new letter…");
    const r = await writeLetter(app.job, app.match);
    setLetter(r.text);
    updateApplication(app.id, { coverLetter: r.text, coverLetterAi: r.ai });
    setBusy("");
  };
  const save = () => updateApplication(app.id, { coverLetter: letter });
  const approve = () => updateApplication(app.id, { coverLetter: letter, status: "approved" });
  const applyNow = async () => {
    setBusy("Applying…");
    updateApplication(app.id, { coverLetter: letter, status: "approved" });
    const msg = await applyOne({ ...app, coverLetter: letter, status: "approved" }, { autoSubmit });
    setBusy("");
    onMessage(msg);
  };

  return (
    <div className="card">
      <JobSummary job={app.job} match={app.match} bare />
      <label className="field" style={{ marginTop: 12 }}>
        <span className="row between">Cover letter <span className={`badge ${app.coverLetterAi ? "accent" : ""}`}>{app.coverLetterAi ? "AI written" : "Template"}</span></span>
        <textarea rows={9} value={letter} onChange={(e) => setLetter(e.target.value)} onBlur={() => dirty && save()} />
      </label>
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn sm" disabled={!!busy} onClick={() => void regenerate()}>🔄 {hasAi() ? "Rewrite with AI" : "Regenerate"}</button>
        <button className="btn sm ghost" onClick={() => void navigator.clipboard.writeText(letter)}>Copy</button>
        <div className="spacer" />
        {busy && <span className="small muted">{busy}</span>}
        <button className="btn sm danger" disabled={!!busy} onClick={() => updateApplication(app.id, { status: "skipped" })}>Skip</button>
        <button className="btn sm" disabled={!!busy} onClick={approve}>✓ Approve</button>
        <button className="btn sm primary" disabled={!!busy} onClick={() => void applyNow()}>🚀 Approve & apply now</button>
      </div>
    </div>
  );
}

function ApprovedItem({ app }: { app: Application }) {
  return (
    <div className="card row">
      <div style={{ flex: 1, minWidth: 200 }}>
        <strong>{app.job.title}</strong>
        <div className="small muted">{app.job.company} · {app.match.score}% match{app.applyMethod === "manual" ? " · opened for manual apply" : ""}</div>
      </div>
      <button className="btn sm ghost" onClick={() => updateApplication(app.id, { status: "ready" })}>Back to queue</button>
      <button className="btn sm" onClick={() => openForManualApply(app)}>Open & copy letter ↗</button>
      <button className="btn sm good" onClick={() => updateApplication(app.id, { status: "applied", applyMethod: app.applyMethod ?? "manual" })}>✓ Mark as applied</button>
    </div>
  );
}

export default function ReviewPage() {
  const appMap = useStore((s) => s.applications);
  const apps = Object.values(appMap);
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [sending, setSending] = useState(false);
  const [helperOn, setHelperOn] = useState(false);
  const [message, setMessage] = useState("");
  const ready = apps.filter((a) => a.status === "ready").sort((a, b) => b.match.score - a.match.score);
  const approved = apps.filter((a) => a.status === "approved");

  useEffect(() => {
    void helperHealth().then((h) => setHelperOn(!!h));
  }, []);

  const sendApproved = async () => {
    setSending(true);
    const online = !!(await helperHealth());
    setHelperOn(online);
    if (!online) {
      // Opening many tabs at once gets blocked by browsers, so do them one by one instead
      setMessage("The Local Helper isn't running, so applications can't be sent automatically. Start it (Help & Setup), or use “Open & copy letter” on each job below.");
    } else {
      for (const a of approved) await applyOne(a, { autoSubmit });
      setMessage("");
    }
    setSending(false);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Review Queue</h1>
          <p className="muted">Nothing is sent without your OK. Check each match and cover letter, then approve.</p>
        </div>
        <label className="check small" title="When off, the Local Helper fills in everything but leaves the final Submit click to you.">
          <input type="checkbox" checked={autoSubmit} onChange={(e) => setAutoSubmit(e.target.checked)} />
          Local Helper presses the final “Submit”
        </label>
      </div>

      {message && <div className="banner warn" style={{ marginBottom: 14 }}>{message} <button className="btn sm ghost" onClick={() => setMessage("")}>×</button></div>}

      {approved.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <div className="row between" style={{ marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>✅ Approved ({approved.length})</h2>
            <button className="btn sm primary" disabled={sending} onClick={() => void sendApproved()} title={helperOn ? "" : "Needs the Local Helper"}>
              {sending ? "Sending…" : helperOn ? "🚀 Send all with Local Helper" : "Send all (needs Local Helper)"}
            </button>
          </div>
          <div className="stack">{approved.map((a) => <ApprovedItem key={a.id} app={a} />)}</div>
        </div>
      )}

      <h2>Waiting for review ({ready.length})</h2>
      {ready.length === 0 ? (
        <Empty icon="🎉" title="Queue is empty">Run the agents or click “Prepare application” on the Find Jobs page.</Empty>
      ) : (
        ready.map((a) => <ReviewItem key={a.id} app={a} autoSubmit={autoSubmit} onMessage={setMessage} />)
      )}
    </>
  );
}
