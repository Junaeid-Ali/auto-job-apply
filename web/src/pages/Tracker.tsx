import { useState, type DragEvent } from "react";
import { updateApplication, useStore } from "../lib/store";
import { timeAgo } from "../components/ui";
import type { Application, AppStatus } from "../lib/types";

const COLUMNS: { status: AppStatus; label: string; icon: string }[] = [
  { status: "applied", label: "Applied", icon: "📨" },
  { status: "viewed", label: "Viewed", icon: "👀" },
  { status: "interview", label: "Interview", icon: "🗣️" },
  { status: "offer", label: "Offer", icon: "🎉" },
  { status: "rejected", label: "Rejected", icon: "✖️" },
];

function Card({ a, onOpen }: { a: Application; onOpen: () => void }) {
  const followUp = a.status === "applied" && a.followUpDue && new Date(a.followUpDue) < new Date();
  return (
    <div className="kcard" draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", a.id)} onClick={onOpen}>
      <div className="t">{a.job.title}</div>
      <div className="muted">{a.job.company}</div>
      <div className="row" style={{ marginTop: 6, gap: 6 }}>
        <span className="badge">{a.match.score}%</span>
        {a.appliedAt && <span className="small muted">{timeAgo(a.appliedAt)}</span>}
        {followUp && <span className="badge warn">Follow up</span>}
      </div>
    </div>
  );
}

export default function TrackerPage() {
  const appMap = useStore((s) => s.applications);
  const apps = Object.values(appMap);
  const [over, setOver] = useState<AppStatus | null>(null);
  const [open, setOpen] = useState<Application | null>(null);

  const drop = (e: DragEvent, status: AppStatus) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/plain");
    if (id) updateApplication(id, { status });
  };

  const tracked = apps.filter((a) => COLUMNS.some((c) => c.status === a.status));
  const current = open ? apps.find((a) => a.id === open.id) ?? null : null;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Application Tracker</h1>
          <p className="muted">Drag cards between columns when you hear back from employers. Click a card for details and notes.</p>
        </div>
        <span className="badge accent">{tracked.length} tracked</span>
      </div>

      <div className="kanban">
        {COLUMNS.map((c) => {
          const items = apps.filter((a) => a.status === c.status).sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
          return (
            <div
              key={c.status}
              className={`col ${over === c.status ? "over" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setOver(c.status); }}
              onDragLeave={() => setOver(null)}
              onDrop={(e) => drop(e, c.status)}
            >
              <h3><span>{c.icon} {c.label}</span><span className="muted">{items.length}</span></h3>
              {items.map((a) => <Card key={a.id} a={a} onOpen={() => setOpen(a)} />)}
            </div>
          );
        })}
      </div>

      {current && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="row between">
            <div>
              <h2>{current.job.title}</h2>
              <div className="muted">{current.job.company} · {current.job.location} · applied {current.appliedAt ? new Date(current.appliedAt).toLocaleString() : "—"} via {current.applyMethod ?? "—"}</div>
            </div>
            <div className="row">
              <select style={{ width: "auto" }} value={current.status} onChange={(e) => updateApplication(current.id, { status: e.target.value as AppStatus })}>
                {[...COLUMNS.map((c) => c.status), "ready", "approved", "skipped"].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <a className="btn sm" href={current.job.url} target="_blank" rel="noopener noreferrer">Posting ↗</a>
              <button className="btn sm ghost" onClick={() => setOpen(null)}>Close</button>
            </div>
          </div>
          <div className="grid cols-2" style={{ marginTop: 12 }}>
            <label className="field">Notes (interview dates, contacts…)
              <textarea rows={7} defaultValue={current.notes} key={current.id} onBlur={(e) => updateApplication(current.id, { notes: e.target.value })} />
            </label>
            <label className="field">Cover letter sent
              <textarea rows={7} readOnly value={current.coverLetter} />
            </label>
          </div>
        </div>
      )}
    </>
  );
}
