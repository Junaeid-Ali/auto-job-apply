import { useSyncExternalStore } from "react";
import type { AgentLog, AgentName, AppState, Application, AppStatus, Job, MatchResult } from "./types";
import { decryptJson, encryptJson, type Vault } from "./crypto";

const PLAIN_KEY = "aja:state";
const VAULT_KEY = "aja:vault";

export const DEFAULT_MODEL = "claude-opus-5-5";

export function emptyState(): AppState {
  return {
    version: 1,
    profile: {
      name: "",
      email: "",
      phone: "",
      location: "",
      headline: "",
      summary: "",
      skills: [],
      yearsExperience: 0,
      experience: [],
      education: [],
      links: {},
      sources: [],
    },
    preferences: {
      keywords: [],
      locations: ["Remote", "Dhaka"],
      workMode: "any",
      jobType: "any",
      minSalary: 0,
      minMatchScore: 60,
      dailyApplyLimit: 15,
      blockedCompanies: [],
      sources: ["remotive", "arbeitnow", "jobicy", "bdjobs", "linkedin"],
      autopilot: false,
      autoApproveAbove: 0,
    },
    jobs: {},
    matches: {},
    applications: {},
    dismissedJobs: [],
    logs: [],
    chat: [],
    settings: {
      anthropicApiKey: "",
      model: DEFAULT_MODEL,
      helperUrl: "http://localhost:4317",
      notifications: false,
      onboarded: false,
    },
  };
}

function merge(saved: Partial<AppState>): AppState {
  const base = emptyState();
  return {
    ...base,
    ...saved,
    profile: { ...base.profile, ...saved.profile },
    preferences: { ...base.preferences, ...saved.preferences },
    settings: { ...base.settings, ...saved.settings },
  } as AppState;
}

// ---------- state container ----------

let state: AppState = emptyState();
let passphrase: string | null = null;
let locked = false;
const listeners = new Set<() => void>();

function loadInitial() {
  const vault = localStorage.getItem(VAULT_KEY);
  if (vault) {
    locked = true;
    return;
  }
  const raw = localStorage.getItem(PLAIN_KEY);
  if (raw) {
    try {
      state = merge(JSON.parse(raw));
    } catch {
      state = emptyState();
    }
  }
}
loadInitial();

let saveTimer: number | undefined;
function scheduleSave() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(persist, 300);
}

async function persist() {
  if (locked) return;
  try {
    if (passphrase) {
      const vault = await encryptJson(state, passphrase);
      localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
      localStorage.removeItem(PLAIN_KEY);
    } else {
      localStorage.setItem(PLAIN_KEY, JSON.stringify(state));
    }
  } catch (e) {
    console.error("Could not save state", e);
    addLog("System", "error", "Could not save data in this browser (storage may be full). Try removing the stored resume file or old jobs.");
  }
}

function emit() {
  listeners.forEach((l) => l());
}

export function getState(): AppState {
  return state;
}

export function setState(updater: (s: AppState) => AppState) {
  state = updater(state);
  scheduleSave();
  emit();
}

export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => selector(state),
  );
}

// ---------- lock / encryption ----------

export function isLocked() {
  return locked;
}
export function isEncrypted() {
  return passphrase !== null || localStorage.getItem(VAULT_KEY) !== null;
}

export async function unlock(pass: string): Promise<boolean> {
  const raw = localStorage.getItem(VAULT_KEY);
  if (!raw) return true;
  try {
    const data = await decryptJson<AppState>(JSON.parse(raw) as Vault, pass);
    state = merge(data);
    passphrase = pass;
    locked = false;
    emit();
    return true;
  } catch {
    return false;
  }
}

export async function enableEncryption(pass: string) {
  passphrase = pass;
  await persist();
  emit();
}

export async function disableEncryption() {
  passphrase = null;
  localStorage.removeItem(VAULT_KEY);
  await persist();
  emit();
}

export function lockNow() {
  if (!passphrase) return;
  void persist().then(() => {
    passphrase = null;
    locked = true;
    state = emptyState();
    emit();
  });
}

export function wipeAll() {
  localStorage.removeItem(PLAIN_KEY);
  localStorage.removeItem(VAULT_KEY);
  passphrase = null;
  locked = false;
  state = emptyState();
  emit();
}

// ---------- helpers & actions ----------

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const nowIso = () => new Date().toISOString();

export function addLog(agent: AgentName, level: AgentLog["level"], message: string) {
  setState((s) => ({
    ...s,
    logs: [{ id: uid(), at: nowIso(), agent, level, message }, ...s.logs].slice(0, 400),
  }));
}

export function upsertJobs(jobs: Job[]): number {
  let added = 0;
  setState((s) => {
    const next = { ...s.jobs };
    for (const j of jobs) {
      if (!next[j.id]) added++;
      next[j.id] = { ...j, foundAt: next[j.id]?.foundAt ?? j.foundAt };
    }
    // keep the newest 600 jobs to stay within browser storage
    const ids = Object.keys(next);
    if (ids.length > 600) {
      const sorted = ids.sort((a, b) => (next[b].foundAt > next[a].foundAt ? 1 : -1));
      const keep = new Set(sorted.slice(0, 600));
      for (const id of ids) if (!keep.has(id) && !s.applications[appIdFor(id)]) delete next[id];
    }
    return { ...s, jobs: next };
  });
  return added;
}

export function setMatches(m: Record<string, MatchResult>) {
  setState((s) => ({ ...s, matches: { ...s.matches, ...m } }));
}

export const appIdFor = (jobId: string) => "app_" + jobId;

export function createApplication(job: Job, match: MatchResult, coverLetter: string, ai: boolean, status: AppStatus = "ready"): Application {
  const app: Application = {
    id: appIdFor(job.id),
    jobId: job.id,
    job,
    match,
    coverLetter,
    coverLetterAi: ai,
    status,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    notes: "",
  };
  setState((s) => (s.applications[app.id] ? s : { ...s, applications: { ...s.applications, [app.id]: app } }));
  return app;
}

export function updateApplication(id: string, patch: Partial<Application>) {
  setState((s) => {
    const cur = s.applications[id];
    if (!cur) return s;
    const next: Application = { ...cur, ...patch, updatedAt: nowIso() };
    if (patch.status === "applied" && !cur.appliedAt) {
      next.appliedAt = nowIso();
      next.followUpDue = new Date(Date.now() + 7 * 864e5).toISOString();
    }
    return { ...s, applications: { ...s.applications, [id]: next } };
  });
}

export function dismissJob(jobId: string) {
  setState((s) => ({ ...s, dismissedJobs: Array.from(new Set([...s.dismissedJobs, jobId])) }));
}

export function exportBackup(): string {
  return JSON.stringify(state, null, 2);
}

export function importBackup(json: string) {
  const parsed = JSON.parse(json) as Partial<AppState>;
  if (!parsed || typeof parsed !== "object" || !("profile" in parsed)) throw new Error("Not a valid backup file");
  setState(() => merge(parsed));
}

/** Applications sent today (for the daily limit). */
export function appliedToday(s: AppState): number {
  const today = new Date().toDateString();
  return Object.values(s.applications).filter((a) => a.appliedAt && new Date(a.appliedAt).toDateString() === today).length;
}
