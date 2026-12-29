import { useRef, useState, type DragEvent } from "react";
import { addLog, emptyState, setState, useStore } from "../lib/store";
import { extractText, mergeProfile, parseResumeText, readAsDataUrl } from "../lib/resumeParser";
import { aiParseProfile, friendlyError, hasAi } from "../lib/ai";
import { matchAll } from "../lib/agents";
import { ChipInput } from "../components/ui";
import type { Profile, ProfileSource } from "../lib/types";

const MAX_ATTACH = 2.5 * 1024 * 1024;

function Dropzone({ onFile, label, accept }: { onFile: (f: File) => void; label: string; accept: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  };
  return (
    <div
      className={`dropzone ${over ? "over" : ""}`}
      onClick={() => ref.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <div style={{ fontSize: 30 }}>📄</div>
      <strong>{label}</strong>
      <div className="small muted">Drag & drop or click to choose ({accept})</div>
      <input ref={ref} type="file" hidden accept={accept} onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </div>
  );
}

export default function ProfilePage() {
  const profile = useStore((s) => s.profile);
  const [tab, setTab] = useState<ProfileSource>("resume");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ kind: "good" | "bad"; text: string } | null>(null);

  const update = (patch: Partial<Profile>) => setState((s) => ({ ...s, profile: { ...s.profile, ...patch, updatedAt: new Date().toISOString() } }));

  const importFile = async (file: File, source: ProfileSource, attach: boolean) => {
    setMsg(null);
    setBusy("Reading your file…");
    try {
      const text = await extractText(file);
      if (text.trim().length < 40) throw new Error("Could not read text from this file. If it is a scanned image, export it as a text PDF or DOCX.");
      let parsed: Partial<Profile>;
      let usedAi = false;
      if (hasAi()) {
        setBusy("AI is reading your profile…");
        try {
          // AI reads the content; the built-in parser still picks up profile links
          parsed = { ...(await aiParseProfile(text)), links: parseResumeText(text, source).links, sources: [source] };
          usedAi = true;
        } catch (e) {
          addLog("System", "warn", `AI parsing failed (${friendlyError(e)}); used the built-in parser.`);
          parsed = parseResumeText(text, source);
        }
      } else {
        parsed = parseResumeText(text, source);
      }
      const patch: Partial<Profile> = {};
      if (attach) {
        if (file.size <= MAX_ATTACH) {
          patch.resumeDataUrl = await readAsDataUrl(file);
          patch.resumeFileName = file.name;
        } else {
          setMsg({ kind: "bad", text: "The file is larger than 2.5 MB, so it was read but not saved for attaching. Upload a smaller PDF to attach it to applications." });
        }
      }
      setState((s) => ({ ...s, profile: { ...mergeProfile(s.profile, parsed), ...patch } }));
      // Use the headline as a default search keyword
      setState((s) => (s.preferences.keywords.length || !s.profile.headline ? s : { ...s, preferences: { ...s.preferences, keywords: [s.profile.headline.split(/[|,–-]/)[0].trim()].filter(Boolean) } }));
      matchAll();
      addLog("System", "success", `Imported profile from ${file.name} (${usedAi ? "AI" : "built-in"} parser): ${parsed.skills?.length ?? 0} skills found.`);
      setMsg((m) => m ?? { kind: "good", text: `Imported ${parsed.skills?.length ?? 0} skills${usedAi ? " with AI" : ""}. Check the details below and fix anything that's wrong.` });
    } catch (e) {
      setMsg({ kind: "bad", text: friendlyError(e) });
    } finally {
      setBusy("");
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>My Profile</h1>
          <p className="muted">Import your details once. The agents use them to match jobs and fill in applications.</p>
        </div>
        <div className="row">
          <div className="chips">
            {profile.sources.map((s) => <span key={s} className="badge good">✓ {s === "bdjobs" ? "BD Jobs" : s === "linkedin" ? "LinkedIn" : s}</span>)}
          </div>
          {(profile.name || profile.skills.length > 0) && (
            <button
              className="btn sm danger"
              onClick={() => {
                if (!confirm("Clear your profile (name, skills, experience, education and the stored resume file)? Jobs and applications are kept.")) return;
                setState((s) => ({ ...s, profile: emptyState().profile }));
                setMsg(null);
              }}
            >
              Clear profile
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <div className="tabs">
          <button className={`tab ${tab === "resume" ? "active" : ""}`} onClick={() => setTab("resume")}>📄 Resume / CV</button>
          <button className={`tab ${tab === "linkedin" ? "active" : ""}`} onClick={() => setTab("linkedin")}>💼 LinkedIn</button>
          <button className={`tab ${tab === "bdjobs" ? "active" : ""}`} onClick={() => setTab("bdjobs")}>🇧🇩 BD Jobs</button>
        </div>

        {tab === "resume" && (
          <div className="stack">
            <Dropzone label="Upload your resume" accept=".pdf,.docx,.txt" onFile={(f) => void importFile(f, "resume", true)} />
            <p className="small muted">This file is also attached when the Local Helper applies for you. {profile.resumeFileName && <>Current: <strong>{profile.resumeFileName}</strong></>}</p>
          </div>
        )}

        {tab === "linkedin" && (
          <div className="grid cols-2">
            <div>
              <h3>Import from LinkedIn</h3>
              <ol className="small">
                <li>Open your profile on <a href="https://www.linkedin.com/in/me/" target="_blank" rel="noopener noreferrer">linkedin.com</a></li>
                <li>Click <strong>More</strong> (or <strong>Resources</strong>) → <strong>Save to PDF</strong></li>
                <li>Upload that PDF here</li>
              </ol>
              <p className="small muted">LinkedIn doesn't let outside websites read your full profile, so the PDF export is the safe, official way.</p>
              <label className="field">LinkedIn profile URL
                <input value={profile.links.linkedin ?? ""} placeholder="https://www.linkedin.com/in/your-name" onChange={(e) => update({ links: { ...profile.links, linkedin: e.target.value } })} />
              </label>
            </div>
            <Dropzone label="Upload LinkedIn profile PDF" accept=".pdf" onFile={(f) => void importFile(f, "linkedin", !profile.resumeDataUrl)} />
          </div>
        )}

        {tab === "bdjobs" && (
          <div className="grid cols-2">
            <div>
              <h3>Import from BD Jobs</h3>
              <ol className="small">
                <li>Sign in at <a href="https://mybdjobs.bdjobs.com/" target="_blank" rel="noopener noreferrer">My Bdjobs</a></li>
                <li>Open <strong>View Resume</strong> → <strong>Download / Print</strong> → save as PDF</li>
                <li>Upload that PDF here</li>
              </ol>
              <p className="small muted">To apply on BD Jobs automatically, start the Local Helper and sign in to BD Jobs once in its browser window. Your password is never given to this website.</p>
              <label className="field">BD Jobs profile / resume link (optional)
                <input value={profile.links.bdjobs ?? ""} placeholder="https://mybdjobs.bdjobs.com/..." onChange={(e) => update({ links: { ...profile.links, bdjobs: e.target.value } })} />
              </label>
            </div>
            <Dropzone label="Upload BD Jobs CV (PDF)" accept=".pdf,.docx" onFile={(f) => void importFile(f, "bdjobs", !profile.resumeDataUrl)} />
          </div>
        )}

        {busy && <div className="banner" style={{ marginTop: 12 }}>⏳ {busy}</div>}
        {msg && <div className={`banner ${msg.kind === "bad" ? "bad" : ""}`} style={{ marginTop: 12 }}>{msg.kind === "good" ? "✅ " : "⚠️ "}{msg.text}</div>}
        {!hasAi() && <p className="small muted" style={{ marginTop: 10 }}>Tip: add a Claude API key in Settings for much more accurate profile reading.</p>}
      </div>

      <div className="card">
        <h2>Details</h2>
        <div className="grid cols-3" style={{ marginTop: 10 }}>
          <label className="field">Full name<input value={profile.name} onChange={(e) => update({ name: e.target.value })} /></label>
          <label className="field">Email<input type="email" value={profile.email} onChange={(e) => update({ email: e.target.value })} /></label>
          <label className="field">Phone<input value={profile.phone} onChange={(e) => update({ phone: e.target.value })} /></label>
          <label className="field">Location<input value={profile.location} placeholder="Dhaka, Bangladesh" onChange={(e) => update({ location: e.target.value })} /></label>
          <label className="field">Headline<input value={profile.headline} placeholder="Frontend Developer" onChange={(e) => update({ headline: e.target.value })} /></label>
          <label className="field">Years of experience<input type="number" min={0} max={50} value={profile.yearsExperience} onChange={(e) => update({ yearsExperience: Number(e.target.value) || 0 })} /></label>
        </div>
        <label className="field" style={{ marginTop: 12 }}>Summary<textarea value={profile.summary} onChange={(e) => update({ summary: e.target.value })} /></label>
        <label className="field" style={{ marginTop: 12 }}>Skills <span className="hint">These drive job matching. Press Enter after each one.</span>
          <ChipInput value={profile.skills} onChange={(skills) => { update({ skills }); matchAll(); }} placeholder="Add a skill, e.g. React" />
        </label>
        <div className="grid cols-3" style={{ marginTop: 12 }}>
          <label className="field">Portfolio / website<input value={profile.links.portfolio ?? ""} onChange={(e) => update({ links: { ...profile.links, portfolio: e.target.value } })} /></label>
          <label className="field">GitHub<input value={profile.links.github ?? ""} onChange={(e) => update({ links: { ...profile.links, github: e.target.value } })} /></label>
        </div>
      </div>

      <div className="grid cols-2">
        <div className="card">
          <div className="row between"><h2>Experience</h2><button className="btn sm" onClick={() => update({ experience: [...profile.experience, { title: "", company: "", period: "", summary: "" }] })}>+ Add</button></div>
          {profile.experience.length === 0 && <p className="muted small">No experience added yet.</p>}
          {profile.experience.map((x, i) => (
            <div key={i} className="stack" style={{ borderTop: i ? "1px solid var(--border)" : 0, paddingTop: i ? 10 : 0, marginTop: 10 }}>
              <div className="row">
                <input style={{ flex: 1 }} placeholder="Job title" value={x.title} onChange={(e) => update({ experience: profile.experience.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)) })} />
                <input style={{ flex: 1 }} placeholder="Company" value={x.company} onChange={(e) => update({ experience: profile.experience.map((y, j) => (j === i ? { ...y, company: e.target.value } : y)) })} />
              </div>
              <div className="row">
                <input style={{ flex: 1 }} placeholder="Period, e.g. Jan 2022 - Present" value={x.period} onChange={(e) => update({ experience: profile.experience.map((y, j) => (j === i ? { ...y, period: e.target.value } : y)) })} />
                <button className="btn sm danger" onClick={() => update({ experience: profile.experience.filter((_, j) => j !== i) })}>Remove</button>
              </div>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="row between"><h2>Education</h2><button className="btn sm" onClick={() => update({ education: [...profile.education, { degree: "", institution: "", year: "" }] })}>+ Add</button></div>
          {profile.education.length === 0 && <p className="muted small">No education added yet.</p>}
          {profile.education.map((x, i) => (
            <div key={i} className="row" style={{ marginTop: 10 }}>
              <input style={{ flex: 2 }} placeholder="Degree" value={x.degree} onChange={(e) => update({ education: profile.education.map((y, j) => (j === i ? { ...y, degree: e.target.value } : y)) })} />
              <input style={{ flex: 2 }} placeholder="Institution" value={x.institution} onChange={(e) => update({ education: profile.education.map((y, j) => (j === i ? { ...y, institution: e.target.value } : y)) })} />
              <input style={{ flex: 1 }} placeholder="Year" value={x.year} onChange={(e) => update({ education: profile.education.map((y, j) => (j === i ? { ...y, year: e.target.value } : y)) })} />
              <button className="btn sm danger" onClick={() => update({ education: profile.education.filter((_, j) => j !== i) })}>×</button>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
