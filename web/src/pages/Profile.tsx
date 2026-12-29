import { emptyState, setState, useStore } from "../lib/store";
import { matchAll } from "../lib/agents";
import { hasAi } from "../lib/ai";
import { CvUpload } from "../components/CvUpload";
import { ChipInput, Seg } from "../components/ui";
import { Icon } from "../components/icons";
import { toast } from "../components/Toast";
import type { Preferences, Profile } from "../lib/types";

/** Re-score jobs shortly after the user stops typing (not on every key press). */
let rescoreTimer = 0;
function rescoreSoon() {
  clearTimeout(rescoreTimer);
  rescoreTimer = window.setTimeout(() => matchAll(), 700);
}

const SOURCE_NAMES: Record<string, string> = { resume: "CV", linkedin: "LinkedIn", bdjobs: "BD Jobs", manual: "Typed in" };

export default function ProfilePage() {
  const profile = useStore((s) => s.profile);
  const p = useStore((s) => s.preferences);

  const update = (patch: Partial<Profile>) => setState((s) => ({ ...s, profile: { ...s.profile, ...patch, updatedAt: new Date().toISOString() } }));
  const updatePrefs = (patch: Partial<Preferences>) => {
    setState((s) => ({ ...s, preferences: { ...s.preferences, ...patch } }));
    rescoreSoon();
  };
  const setExp = (i: number, patch: Partial<Profile["experience"][number]>) => update({ experience: profile.experience.map((y, j) => (j === i ? { ...y, ...patch } : y)) });
  const setEdu = (i: number, patch: Partial<Profile["education"][number]>) => update({ education: profile.education.map((y, j) => (j === i ? { ...y, ...patch } : y)) });

  const hasProfile = !!(profile.name || profile.skills.length || profile.resumeFileName);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Profile</h1>
          <p className="muted">Used to find matching jobs and fill in applications. Saved only in this browser.</p>
        </div>
      </div>

      {/* 1. CV */}
      <div className="card">
        <h2>Your CV</h2>
        {profile.resumeFileName ? (
          <div className="row" style={{ marginTop: 8 }}>
            <div className="big-action" style={{ flex: 1, minWidth: 220 }}>
              <div className="ico"><Icon name="file" size={22} /></div>
              <div style={{ minWidth: 0 }}>
                <strong style={{ wordBreak: "break-all" }}>{profile.resumeFileName}</strong>
                <div className="small muted">Attached when applications are sent · {profile.skills.length} skills found</div>
              </div>
            </div>
            <div style={{ minWidth: 240 }}><CvUpload compact label="Upload a new CV" hint="Replaces the details below" /></div>
          </div>
        ) : (
          <div style={{ marginTop: 8 }}>
            <CvUpload />
            {!hasAi() && <p className="tiny muted" style={{ marginTop: 8 }}>Tip: with a <a href="#/settings?tab=ai">Claude AI key</a> your CV is read more accurately.</p>}
          </div>
        )}

        <details className="more" style={{ marginTop: 14 }}>
          <summary>Import from LinkedIn or BD Jobs <Icon name="chevronDown" size={16} /></summary>
          <div className="grid cols-2" style={{ marginTop: 12 }}>
            <div className="card stack" style={{ background: "var(--panel-2)", border: 0 }}>
              <h3>LinkedIn</h3>
              <ol className="steps-list small">
                <li>Open <a href="https://www.linkedin.com/in/me/" target="_blank" rel="noopener noreferrer">your LinkedIn profile</a></li>
                <li>Click <strong>More</strong> → <strong>Save to PDF</strong></li>
                <li>Upload the PDF here</li>
              </ol>
              <CvUpload source="linkedin" compact label="Upload LinkedIn PDF" hint="PDF" />
              <label className="field">Profile link <span className="hint">optional</span>
                <input value={profile.links.linkedin ?? ""} placeholder="https://www.linkedin.com/in/your-name" onChange={(e) => update({ links: { ...profile.links, linkedin: e.target.value } })} />
              </label>
            </div>
            <div className="card stack" style={{ background: "var(--panel-2)", border: 0 }}>
              <h3>BD Jobs</h3>
              <ol className="steps-list small">
                <li>Sign in to <a href="https://mybdjobs.bdjobs.com/" target="_blank" rel="noopener noreferrer">My Bdjobs</a></li>
                <li>Open <strong>View Resume</strong> → <strong>Download</strong> (save as PDF)</li>
                <li>Upload the PDF here</li>
              </ol>
              <CvUpload source="bdjobs" compact label="Upload BD Jobs CV" hint="PDF or Word" />
              <label className="field">Profile link <span className="hint">optional</span>
                <input value={profile.links.bdjobs ?? ""} placeholder="https://mybdjobs.bdjobs.com/..." onChange={(e) => update({ links: { ...profile.links, bdjobs: e.target.value } })} />
              </label>
            </div>
          </div>
          <p className="tiny muted" style={{ marginTop: 10 }}>LinkedIn and BD Jobs don't let other websites read your profile directly, so the PDF is the safe, official way.</p>
        </details>
      </div>

      {/* 2. What job */}
      <div className="card section stack">
        <h2>What job are you looking for?</h2>
        <label className="field">Job titles <span className="hint">We search for each one. Press Enter after each.</span>
          <ChipInput value={p.keywords} onChange={(keywords) => updatePrefs({ keywords })} placeholder="e.g. Accountant, React developer" />
        </label>
        <label className="field">Where? <span className="hint">Cities or “Remote”. Leave empty for anywhere.</span>
          <ChipInput value={p.locations} onChange={(locations) => updatePrefs({ locations })} placeholder="e.g. Dhaka" />
        </label>
        <div className="grid cols-2">
          <div className="field">Work style
            <Seg value={p.workMode} onChange={(workMode) => updatePrefs({ workMode })} options={[{ value: "any", label: "Any" }, { value: "remote", label: "Remote" }, { value: "onsite", label: "In office" }, { value: "hybrid", label: "Hybrid" }]} />
          </div>
          <label className="field">Job type
            <select value={p.jobType} onChange={(e) => updatePrefs({ jobType: e.target.value as Preferences["jobType"] })}>
              <option value="any">Any</option><option value="full-time">Full-time</option><option value="part-time">Part-time</option><option value="contract">Contract</option><option value="internship">Internship</option>
            </select>
          </label>
        </div>
        <label className="field" style={{ maxWidth: 320 }}>Lowest monthly salary you'd accept <span className="hint">In Taka (BDT). Optional.</span>
          <input type="number" min={0} inputMode="numeric" value={p.minSalary || ""} placeholder="No minimum" onChange={(e) => updatePrefs({ minSalary: Number(e.target.value) || 0 })} />
        </label>
        <p className="tiny muted" style={{ margin: 0 }}>More options (match score, daily limit, job sites, autopilot) are in <a href="#/settings?tab=automation">Settings → Automation</a>.</p>
      </div>

      {/* 3. Details */}
      <div className="card section">
        <div className="row between">
          <h2>Your details</h2>
          <div className="chips">
            {profile.sources.map((s) => <span key={s} className="pill good"><Icon name="check" size={12} />{SOURCE_NAMES[s] ?? s}</span>)}
          </div>
        </div>
        <p className="small muted">Read from your CV. Fix anything that's wrong; it's used to fill in application forms.</p>
        <div className="grid cols-3" style={{ marginTop: 10 }}>
          <label className="field">Full name<input value={profile.name} autoComplete="name" onChange={(e) => update({ name: e.target.value })} /></label>
          <label className="field">Email<input type="email" value={profile.email} autoComplete="email" onChange={(e) => update({ email: e.target.value })} /></label>
          <label className="field">Phone<input value={profile.phone} autoComplete="tel" onChange={(e) => update({ phone: e.target.value })} /></label>
          <label className="field">City<input value={profile.location} placeholder="Dhaka, Bangladesh" onChange={(e) => update({ location: e.target.value })} /></label>
          <label className="field">Current job title<input value={profile.headline} placeholder="e.g. Accountant" onChange={(e) => update({ headline: e.target.value })} /></label>
          <label className="field">Years of experience<input type="number" min={0} max={50} value={profile.yearsExperience} onChange={(e) => { update({ yearsExperience: Number(e.target.value) || 0 }); rescoreSoon(); }} /></label>
        </div>
        <label className="field" style={{ marginTop: 14 }}>Skills <span className="hint">The most important part for matching. Press Enter after each one.</span>
          <ChipInput value={profile.skills} onChange={(skills) => { update({ skills }); rescoreSoon(); }} placeholder="Add a skill, e.g. Excel" />
        </label>

        <details className="more" style={{ marginTop: 16 }}>
          <summary>Summary, links, experience &amp; education <Icon name="chevronDown" size={16} /></summary>
          <div className="stack" style={{ marginTop: 12 }}>
            <label className="field">Short summary<textarea value={profile.summary} onChange={(e) => update({ summary: e.target.value })} /></label>
            <div className="grid cols-2">
              <label className="field">Website / portfolio<input value={profile.links.portfolio ?? ""} onChange={(e) => update({ links: { ...profile.links, portfolio: e.target.value } })} /></label>
              <label className="field">GitHub<input value={profile.links.github ?? ""} onChange={(e) => update({ links: { ...profile.links, github: e.target.value } })} /></label>
            </div>

            <div>
              <div className="row between"><h3 style={{ margin: 0 }}>Experience</h3><button className="btn sm" onClick={() => update({ experience: [...profile.experience, { title: "", company: "", period: "", summary: "" }] })}>Add job</button></div>
              {profile.experience.length === 0 && <p className="muted small">None added.</p>}
              {profile.experience.map((x, i) => (
                <div key={i} className="row" style={{ marginTop: 8 }}>
                  <input style={{ flex: "2 1 160px" }} placeholder="Job title" aria-label="Job title" value={x.title} onChange={(e) => setExp(i, { title: e.target.value })} />
                  <input style={{ flex: "2 1 160px" }} placeholder="Company" aria-label="Company" value={x.company} onChange={(e) => setExp(i, { company: e.target.value })} />
                  <input style={{ flex: "1 1 130px" }} placeholder="e.g. 2022 – now" aria-label="Period" value={x.period} onChange={(e) => setExp(i, { period: e.target.value })} />
                  <button className="btn ghost icon" aria-label="Remove job" onClick={() => update({ experience: profile.experience.filter((_, j) => j !== i) })}><Icon name="trash" size={16} /></button>
                </div>
              ))}
            </div>

            <div>
              <div className="row between"><h3 style={{ margin: 0 }}>Education</h3><button className="btn sm" onClick={() => update({ education: [...profile.education, { degree: "", institution: "", year: "" }] })}>Add degree</button></div>
              {profile.education.length === 0 && <p className="muted small">None added.</p>}
              {profile.education.map((x, i) => (
                <div key={i} className="row" style={{ marginTop: 8 }}>
                  <input style={{ flex: "2 1 160px" }} placeholder="Degree" aria-label="Degree" value={x.degree} onChange={(e) => setEdu(i, { degree: e.target.value })} />
                  <input style={{ flex: "2 1 160px" }} placeholder="School / university" aria-label="Institution" value={x.institution} onChange={(e) => setEdu(i, { institution: e.target.value })} />
                  <input style={{ flex: "1 1 80px" }} placeholder="Year" aria-label="Year" value={x.year} onChange={(e) => setEdu(i, { year: e.target.value })} />
                  <button className="btn ghost icon" aria-label="Remove degree" onClick={() => update({ education: profile.education.filter((_, j) => j !== i) })}><Icon name="trash" size={16} /></button>
                </div>
              ))}
            </div>
          </div>
        </details>
      </div>

      {hasProfile && (
        <div style={{ marginTop: 18, textAlign: "right" }}>
          <button
            className="linkbtn muted small"
            onClick={() => {
              if (!confirm("Clear your profile (details, skills and the saved CV file)? Your jobs and applications are kept.")) return;
              setState((s) => ({ ...s, profile: emptyState().profile }));
              toast("Profile cleared.", { kind: "info" });
            }}
          >
            Clear my profile
          </button>
        </div>
      )}
    </>
  );
}
