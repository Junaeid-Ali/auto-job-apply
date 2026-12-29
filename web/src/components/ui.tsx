import { useState, type ReactNode } from "react";
import type { Job, MatchResult } from "../lib/types";
import { scoreColor } from "../lib/matcher";
import { SOURCE_INFO } from "../lib/jobSources";
import { Icon, type IconName } from "./icons";

export function ScoreRing({ score }: { score: number }) {
  return (
    <div className="score" style={{ ["--p" as string]: score, ["--c" as string]: scoreColor(score) }} title={`${score}% match with your profile`}>
      <span>{score}%</span>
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
      {value.length > 0 && (
        <div className="chips">
          {value.map((v) => (
            <span key={v} className="chip">
              {v}
              <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))}><Icon name="x" size={14} /></button>
            </span>
          ))}
        </div>
      )}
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

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? "on" : ""} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A job in a list: score, title, company/location, one main action. Details open on click. */
export function JobCard({ job, match, actions, children }: { job: Job; match?: MatchResult; actions?: ReactNode; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="job">
      {match && <ScoreRing score={match.score} />}
      <div className="body">
        <button className="title" onClick={() => setOpen(!open)} aria-expanded={open}>{job.title}</button>
        <div className="meta">
          <span>{job.company}</span>
          <span><Icon name="mapPin" size={14} />{job.location}</span>
          {job.remote && <span className="pill accent">Remote</span>}
          {job.salary && <span>{job.salary}</span>}
        </div>
        {match && match.matchedSkills.length > 0 && !open && (
          <div className="tiny muted" style={{ marginTop: 6 }}>
            Matches your skills: {match.matchedSkills.slice(0, 4).join(", ")}{match.matchedSkills.length > 4 ? ` +${match.matchedSkills.length - 4}` : ""}
          </div>
        )}
        {open && (
          <div className="why">
            {match && (
              <>
                <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Why it's a {match.score}% match{match.ai ? " (checked by AI)" : ""}</div>
                <ul className="small muted" style={{ margin: "0 0 8px", paddingLeft: 18 }}>
                  {match.reasons.filter((r) => !/^missing/i.test(r)).map((r) => <li key={r}>{r}</li>)}
                </ul>
                {match.missingSkills.length > 0 && (
                  <div className="chips" style={{ marginBottom: 4 }}>
                    {match.missingSkills.map((s) => <span key={s} className="pill warn">You don't list: {s}</span>)}
                  </div>
                )}
              </>
            )}
            <div className="desc">{job.description || "No description provided."}</div>
            <div className="row" style={{ marginTop: 10 }}>
              <a className="btn sm" href={job.url} target="_blank" rel="noopener noreferrer"><Icon name="external" size={15} />View original post on {SOURCE_INFO[job.source]?.label ?? job.source}</a>
              {children}
            </div>
          </div>
        )}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="card empty">
      <div className="ico"><Icon name={icon} size={26} /></div>
      <h3>{title}</h3>
      <div>{children}</div>
    </div>
  );
}

export function JobSkeleton({ n = 4 }: { n?: number }) {
  return (
    <>
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="job">
          <div className="skeleton" style={{ width: 44, height: 44, borderRadius: "50%" }} />
          <div className="body stack" style={{ gap: 8 }}>
            <div className="skeleton" style={{ height: 16, width: "55%" }} />
            <div className="skeleton" style={{ height: 12, width: "35%" }} />
          </div>
        </div>
      ))}
    </>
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
