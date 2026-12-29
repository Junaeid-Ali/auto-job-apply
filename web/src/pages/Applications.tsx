import { useEffect, useState, type DragEvent } from "react";
import { getState, updateApplication, useStore } from "../lib/store";
import { applyOne, openForManualApply, writeLetter } from "../lib/agents";
import { helperHealth } from "../lib/helper";
import { hasAi } from "../lib/ai";
import { useTab } from "../lib/nav";
import { Empty, JobCard, ScoreRing, timeAgo } from "../components/ui";
import { Icon, type IconName } from "../components/icons";
import { toast } from "../components/Toast";
import type { Application, AppStatus } from "../lib/types";

const autoSubmit = () => getState().settings.helperAutoSubmit !== false;

// ---------- To review ----------
function ReviewItem({ app, helperOn }: { app: Application; helperOn: boolean }) {
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState(false);
  const [letter, setLetter] = useState(app.coverLetter);

  useEffect(() => setLetter(app.coverLetter), [app.coverLetter]);

  const rewrite = async () => {
    setBusy("Writing…");
    const r = await writeLetter(app.job, app.match);
    updateApplication(app.id, { coverLetter: r.text, coverLetterAi: r.ai });
    setBusy("");
    toast("New cover letter written.");
  };

  const approve = async () => {
    setBusy("Sending…");
    const approved = { ...app, coverLetter: letter, status: "approved" as const };
    updateApplication(app.id, { coverLetter: letter, status: "approved" });
    if (helperOn) {
      const msg = await applyOne(approved, { autoSubmit: autoSubmit() });
      toast(msg, { kind: "info", ms: 6000 });
    } else {
      openForManualApply(approved);
      toast("Job page opened and your cover letter copied. Paste it there, then mark it as sent.", { kind: "info", action: { label: "To send", href: "#/applications?tab=send" }, ms: 8000 });
    }
    setBusy("");
  };

  return (
    <div className="card" style={{ padding: 0 }}>
      <JobCard job={app.job} match={app.match} />
      <div style={{ padding: "0 18px 16px" }}>
        <div className="row between" style={{ marginTop: 4 }}>
          <span className="small" style={{ fontWeight: 600 }}>Cover letter <span className={`pill ${app.coverLetterAi ? "accent" : ""}`} style={{ marginLeft: 6 }}>{app.coverLetterAi ? "Written by AI" : "From template"}</span></span>
          <div className="row" style={{ gap: 4 }}>
            <button className="btn ghost sm" onClick={() => setEditing(!editing)}><Icon name={editing ? "check" : "pencil"} size={15} />{editing ? "Done" : "Edit"}</button>
            <button className="btn ghost sm" disabled={!!busy} onClick={() => void rewrite()} title={hasAi() ? "Ask AI for a new version" : "Make a new version from the template"}><Icon name="refresh" size={15} />Rewrite</button>
          </div>
        </div>
        {editing ? (
          <textarea style={{ marginTop: 8 }} rows={10} value={letter} onChange={(e) => setLetter(e.target.value)} onBlur={() => letter !== app.coverLetter && updateApplication(app.id, { coverLetter: letter })} aria-label="Cover letter" />
        ) : (
          <div className="letter-preview" onClick={() => setEditing(true)} style={{ cursor: "text" }} title="Click to edit">{letter.replace(/\s+/g, " ")}</div>
        )}
        <div className="row" style={{ marginTop: 12, justifyContent: "flex-end" }}>
          <button className="btn ghost" disabled={!!busy} onClick={() => { updateApplication(app.id, { status: "skipped" }); toast("Skipped.", { kind: "info" }); }}>Skip</button>
          <button className="btn primary" disabled={!!busy} onClick={() => void approve()}>
            {busy === "Sending…" ? <><span className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />Sending…</> : <><Icon name="send" size={16} />{helperOn ? "Approve & send" : "Approve & open job"}</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- To send ----------
function SendItem({ app }: { app: Application }) {
  return (
    <div className="list-row">
      <ScoreRing score={app.match.score} />
      <div style={{ flex: 1, minWidth: 180 }}>
        <strong>{app.job.title}</strong>
        <div className="small muted">{app.job.company}{app.applyMethod === "manual" ? " · opened, waiting for you to finish" : ""}</div>
      </div>
      <div className="row" style={{ gap: 6 }}>
        <button className="btn sm" onClick={() => { openForManualApply(app); toast("Job page opened and cover letter copied.", { kind: "info" }); }}><Icon name="external" size={15} />Open job</button>
        <button className="btn sm good" onClick={() => { updateApplication(app.id, { status: "applied", applyMethod: app.applyMethod ?? "manual" }); toast("Marked as sent. Good luck!"); }}><Icon name="check" size={15} />I've applied</button>
        <button className="btn ghost icon" title="Move back to review" aria-label="Move back to review" onClick={() => updateApplication(app.id, { status: "ready" })}><Icon name="x" size={16} /></button>
      </div>
    </div>
  );
}

// ---------- Sent ----------
const COLUMNS: { status: AppStatus; label: string; icon: IconName }[] = [
  { status: "applied", label: "Sent", icon: "send" },
  { status: "viewed", label: "Viewed", icon: "eye" },
  { status: "interview", label: "Interview", icon: "chat" },
  { status: "offer", label: "Offer", icon: "sparkles" },
  { status: "rejected", label: "Not selected", icon: "x" },
];
const STATUS_OPTIONS: { value: AppStatus; label: string }[] = [
  ...COLUMNS.map((c) => ({ value: c.status, label: c.label })),
  { value: "approved", label: "Not sent yet" },
  { value: "ready", label: "Back to review" },
  { value: "skipped", label: "Skipped" },
];

function SentBoard({ apps }: { apps: Application[] }) {
  const [over, setOver] = useState<AppStatus | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const current = apps.find((a) => a.id === openId) ?? null;

  const move = (id: string, status: AppStatus) => {
    updateApplication(id, { status });
    toast(`Moved to “${STATUS_OPTIONS.find((o) => o.value === status)?.label}”`, { kind: "info" });
  };
  const drop = (e: DragEvent, status: AppStatus) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/plain");
    if (id) move(id, status);
  };

  return (
    <>
      <p className="small muted" style={{ marginTop: -6 }}>Heard back from an employer? Drag the card to the right column, or click it to change the status and add notes.</p>
      <div className="kanban">
        {COLUMNS.map((c) => {
          const items = apps.filter((a) => a.status === c.status).sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
          return (
            <div key={c.status} className={`col ${over === c.status ? "over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(c.status); }} onDragLeave={() => setOver(null)} onDrop={(e) => drop(e, c.status)}>
              <h3><span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><Icon name={c.icon} size={15} />{c.label}</span><span className="muted">{items.length}</span></h3>
              {items.map((a) => {
                const followUp = a.status === "applied" && a.followUpDue && new Date(a.followUpDue) < new Date();
                return (
                  <button key={a.id} type="button" className="kcard" draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", a.id)} onClick={() => setOpenId(a.id)} style={{ width: "100%", textAlign: "left", color: "inherit", font: "inherit" }}>
                    <div className="t">{a.job.title}</div>
                    <div className="muted">{a.job.company}</div>
                    <div className="row" style={{ marginTop: 6, gap: 6 }}>
                      {a.appliedAt && <span className="tiny muted">{timeAgo(a.appliedAt)}</span>}
                      {followUp && <span className="pill warn">Follow up</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>

      {current && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="row between" style={{ alignItems: "flex-start" }}>
            <div>
              <h2>{current.job.title}</h2>
              <div className="small muted">{current.job.company} · {current.job.location}{current.appliedAt ? ` · sent ${new Date(current.appliedAt).toLocaleDateString()}` : ""}</div>
            </div>
            <button className="btn ghost icon" aria-label="Close" onClick={() => setOpenId(null)}><Icon name="x" /></button>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <label className="field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>Status
              <select style={{ width: "auto" }} value={current.status} onChange={(e) => move(current.id, e.target.value as AppStatus)}>
                {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            <a className="btn sm" href={current.job.url} target="_blank" rel="noopener noreferrer"><Icon name="external" size={15} />Job post</a>
          </div>
          <div className="grid cols-2" style={{ marginTop: 12 }}>
            <label className="field">Notes <span className="hint">Interview dates, contact names, anything useful</span>
              <textarea rows={7} defaultValue={current.notes} key={current.id} onBlur={(e) => updateApplication(current.id, { notes: e.target.value })} />
            </label>
            <label className="field">Cover letter you sent
              <textarea rows={7} readOnly value={current.coverLetter} />
            </label>
          </div>
        </div>
      )}
    </>
  );
}

// ---------- Page ----------
const TABS = ["review", "send", "sent"] as const;
type Tab = (typeof TABS)[number];

export default function ApplicationsPage() {
  const appMap = useStore((s) => s.applications);
  const apps = Object.values(appMap);
  const review = apps.filter((a) => a.status === "ready").sort((a, b) => b.match.score - a.match.score);
  const send = apps.filter((a) => a.status === "approved");
  const sent = apps.filter((a) => COLUMNS.some((c) => c.status === a.status));
  const [tab, setTab] = useTab<Tab>(TABS, review.length ? "review" : send.length ? "send" : "sent");
  const [helperOn, setHelperOn] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    void helperHealth().then((h) => setHelperOn(!!h));
  }, []);

  const sendAll = async () => {
    setSending(true);
    const online = !!(await helperHealth());
    setHelperOn(online);
    if (!online) {
      toast("The Desktop Helper isn't running. Use “Open job” on each one instead.", { kind: "bad", action: { label: "Set up", href: "#/settings?tab=helper" } });
    } else {
      for (const a of send) await applyOne(a, { autoSubmit: autoSubmit() });
      toast("Done. Check the Sent tab.", { action: { label: "Sent", href: "#/applications?tab=sent" } });
    }
    setSending(false);
  };

  const tabBtn = (t: Tab, label: string, n: number) => (
    <button className={`tab ${tab === t ? "active" : ""}`} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
      {label}{n > 0 && <span className={t === "sent" ? "pill" : "count"}>{n}</span>}
    </button>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Applications</h1>
          <p className="muted">Nothing is sent until you approve it.</p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {tabBtn("review", "To review", review.length)}
        {tabBtn("send", "To send", send.length)}
        {tabBtn("sent", "Sent", sent.length)}
      </div>

      {tab === "review" &&
        (review.length === 0 ? (
          <Empty icon="inbox" title="Nothing to review">
            Click <strong>Apply</strong> on a job you like, or let the AI team find matches for you. <a href="#/jobs">Browse jobs</a>
          </Empty>
        ) : (
          <div className="stack">
            {!helperOn && (
              <div className="callout small">
                <Icon name="monitor" style={{ flex: "none", marginTop: 2 }} />
                <span>When you approve, the job page opens and your cover letter is copied, ready to paste. Want it sent for you? <a href="#/settings?tab=helper">Set up the Desktop Helper</a>.</span>
              </div>
            )}
            {review.map((a) => <ReviewItem key={a.id} app={a} helperOn={helperOn} />)}
          </div>
        ))}

      {tab === "send" &&
        (send.length === 0 ? (
          <Empty icon="send" title="Nothing waiting to be sent">Applications you approve appear here until they're sent.</Empty>
        ) : (
          <div className="card">
            <div className="row between" style={{ marginBottom: 4 }}>
              <span className="small muted">{helperOn ? "The Desktop Helper can send these for you." : "Open each job, paste your cover letter, then click “I've applied”."}</span>
              {helperOn && (
                <button className="btn primary sm" disabled={sending} onClick={() => void sendAll()}>
                  <Icon name="send" size={15} />{sending ? "Sending…" : `Send all ${send.length}`}
                </button>
              )}
            </div>
            {send.map((a) => <SendItem key={a.id} app={a} />)}
          </div>
        ))}

      {tab === "sent" &&
        (sent.length === 0 ? (
          <Empty icon="check" title="No applications sent yet">When you send an application it shows up here, so you can track replies.</Empty>
        ) : (
          <SentBoard apps={sent} />
        ))}
    </>
  );
}
