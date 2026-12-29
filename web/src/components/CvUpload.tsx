import { useRef, useState, type DragEvent } from "react";
import { addLog, getState, setState } from "../lib/store";
import { extractText, mergeProfile, parseResumeText, readAsDataUrl } from "../lib/resumeParser";
import { aiParseProfile, friendlyError, hasAi } from "../lib/ai";
import { matchAll } from "../lib/agents";
import { Icon } from "./icons";
import { toast } from "./Toast";
import type { Profile, ProfileSource } from "../lib/types";

const MAX_ATTACH = 5 * 1024 * 1024;

/** Read a CV / LinkedIn PDF / BD Jobs CV and merge it into the profile. */
export async function importCv(file: File, source: ProfileSource): Promise<{ skills: number; warning?: string }> {
  const text = await extractText(file);
  if (text.trim().length < 40) throw new Error("We couldn't read any text in this file. If it's a scanned photo, save it as a normal PDF or Word file and try again.");
  let parsed: Partial<Profile>;
  if (hasAi()) {
    try {
      parsed = { ...(await aiParseProfile(text)), links: parseResumeText(text, source).links, sources: [source] };
    } catch (e) {
      addLog("System", "warn", `AI reading failed (${friendlyError(e)}); used the built-in reader.`);
      parsed = parseResumeText(text, source);
    }
  } else {
    parsed = parseResumeText(text, source);
  }
  const patch: Partial<Profile> = {};
  let warning: string | undefined;
  // The main CV is the file attached to applications. LinkedIn/BD Jobs PDFs are only used if there is none yet.
  if (source === "resume" || !getState().profile.resumeDataUrl) {
    if (file.size <= MAX_ATTACH) {
      patch.resumeDataUrl = await readAsDataUrl(file);
      patch.resumeFileName = file.name;
    } else {
      warning = "This file is over 5 MB, so we read it but won't attach it to applications. Upload a smaller PDF for that.";
    }
  }
  setState((s) => ({ ...s, profile: { ...mergeProfile(s.profile, parsed), ...patch } }));
  // Suggest a search keyword from the headline
  setState((s) => (s.preferences.keywords.length || !s.profile.headline ? s : { ...s, preferences: { ...s.preferences, keywords: [s.profile.headline.split(/[|,–-]/)[0].trim()].filter(Boolean) } }));
  matchAll();
  addLog("System", "success", `Read ${file.name}: found ${parsed.skills?.length ?? 0} skills.`);
  return { skills: parsed.skills?.length ?? 0, warning };
}

export function CvUpload({ source = "resume", label, hint, compact, onDone }: { source?: ProfileSource; label?: string; hint?: string; compact?: boolean; onDone?: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handle = async (file: File) => {
    setError("");
    setBusy(true);
    try {
      const r = await importCv(file, source);
      toast(r.skills ? `Got it! We found ${r.skills} skills in your CV.` : "CV uploaded. Please check your details.", { action: { label: "Review", href: "#/profile" } });
      if (r.warning) setError(r.warning);
      onDone?.();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (f) void handle(f);
  };

  return (
    <div>
      <button
        type="button"
        className={`dropzone ${over ? "over" : ""} ${compact ? "compact" : ""}`}
        onClick={() => ref.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        disabled={busy}
      >
        {busy ? <span className="spinner" /> : <Icon name="upload" size={compact ? 20 : 28} />}
        <span className="dz-text">
          <strong>{busy ? (hasAi() ? "AI is reading your CV…" : "Reading your CV…") : label ?? "Upload your CV"}</strong>
          {!busy && <span className="muted small">{hint ?? "PDF or Word · drag it here or click"}</span>}
        </span>
      </button>
      <input ref={ref} type="file" hidden accept=".pdf,.docx,.txt" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handle(f); e.target.value = ""; }} />
      {error && <div className="inline-msg bad">{error}</div>}
    </div>
  );
}
