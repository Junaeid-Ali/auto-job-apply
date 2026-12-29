import { useState } from "react";
import { updateApplication, useStore } from "../lib/store";
import { applyOne, writeLetter } from "../lib/agents";
import { hasAi } from "../lib/ai";
import { Empty, JobSummary } from "../components/ui";
import type { Application } from "../lib/types";

function ReviewItem({ app, autoSubmit }: { app: Application; autoSubmit: boolean }) {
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
    await applyOne({ ...app, coverLetter: letter, status: "approved" }, { autoSubmit });
    setBusy("");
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

export default function ReviewPage() {
  const appMap = useStore((s) => s.applications);
  const apps = Object.values(appMap);
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [sending, setSending] = useState(false);
  const ready = apps.filter((a) => a.status === "ready").sort((a, b) => b.match.score - a.match.score);
  const approved = apps.filter((a) => a.status === "approved");

  const sendApproved = async () => {
    setSending(true);
    for (const a of approved) await applyOne(a, { autoSubmit });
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

      {approved.length > 0 && (
        <div className="banner row between" style={{ marginBottom: 14 }}>
          <span>✅ {approved.length} approved application(s) waiting to be sent.</span>
          <button className="btn sm primary" disabled={sending} onClick={() => void sendApproved()}>{sending ? "Sending…" : "Send all approved"}</button>
        </div>
      )}

      {ready.length === 0 ? (
        <Empty icon="🎉" title="Queue is empty">Run the agents or click “Prepare application” on the Find Jobs page.</Empty>
      ) : (
        ready.map((a) => <ReviewItem key={a.id} app={a} autoSubmit={autoSubmit} />)
      )}
    </>
  );
}
