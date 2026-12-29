import { useState, type ReactNode } from "react";
import type { Job, MatchResult } from "../lib/types";
import { scoreColor } from "../lib/matcher";
import { SOURCE_INFO } from "../lib/jobSources";

export function ScoreRing({ score }: { score: number }) {
  return (
    <div className="score" style={{ ["--p" as string]: score, ["--c" as string]: scoreColor(score) }} title={`${score}% match`}>
      <span>{score}</span>
    </div>
  );
}

export function ChipInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const parts = draft.split(",").map((x) => x.trim()).filter(Boolean);
    if (parts.length) onChange(Array.from(new Set([...value, ...parts])));
    setDraft("");
  };
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="chips">
        {value.map((v) => (
          <span key={v} className="chip">
            {v}
            <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))}>×</button>
          </span>
        ))}
      </div>
      <input
        value={draft}
        placeholder={placeholder ?? "Type and press Enter"}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
      />
    </div>
  );
}

export function SourceBadge({ job }: { job: Job }) {
  return <span className="badge">{SOURCE_INFO[job.source]?.label ?? job.source}</span>;
}

export function JobSummary({ job, match, children, expanded, bare }: { job: Job; match?: MatchResult; children?: ReactNode; expanded?: boolean; bare?: boolean }) {
  const [open, setOpen] = useState(!!expanded);
  return (
    <div className={bare ? "" : "card"}>
      <div className="job">
        {match && <ScoreRing score={match.score} />}
        <div className="body">
          <div className="row between">
            <div className="title">{job.title}</div>
            <div className="row" style={{ gap: 6 }}>
              {match?.ai && <span className="badge accent">AI scored</span>}
              <SourceBadge job={job} />
            </div>
          </div>
          <div className="meta">
            {job.company} · {job.location}
            {job.remote ? " · Remote" : ""}
            {job.type ? ` · ${job.type}` : ""}
            {job.salary ? ` · ${job.salary}` : ""}
            {job.postedAt ? ` · ${new Date(job.postedAt).toLocaleDateString()}` : ""}
          </div>
          {match && match.reasons.length > 0 && (
            <ul className="small muted" style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {match.reasons.slice(0, open ? 6 : 2).map((r) => <li key={r}>{r}</li>)}
            </ul>
          )}
          {open && (
            <>
              {match && match.matchedSkills.length > 0 && (
                <div className="chips" style={{ marginTop: 8 }}>
                  {match.matchedSkills.map((s) => <span key={s} className="badge good">✓ {s}</span>)}
                  {match.missingSkills.map((s) => <span key={s} className="badge warn">{s}</span>)}
                </div>
              )}
              <div className="desc" style={{ marginTop: 10 }}>{job.description || "No description provided."}</div>
            </>
          )}
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn sm ghost" onClick={() => setOpen(!open)}>{open ? "Less" : "Details"}</button>
            <a className="btn sm ghost" href={job.url} target="_blank" rel="noopener noreferrer">Open posting ↗</a>
            <div className="spacer" />
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: ReactNode }) {
  return (
    <div className="card empty">
      <div style={{ fontSize: 34 }}>{icon}</div>
      <h3>{title}</h3>
      <div>{children}</div>
    </div>
  );
}

export function timeAgo(iso?: string): string {
  if (!iso) return "";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
