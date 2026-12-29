import { useSyncExternalStore } from "react";
import type { AgentLog, AgentName, AppState, Application, AppStatus, Job, MatchResult } from "./types";
import { clearKeyCache, decryptJson, encryptJson, type Vault } from "./crypto";
import { idbDel, idbGet, idbSet } from "./idb";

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
// Data lives in IndexedDB (plain JSON, or an encrypted "vault" when a passphrase is set).
// Older versions used localStorage; that data is moved over on first load.

let state: AppState = emptyState();
let passphrase: string | null = null;
let locked = false;
let hasVault = false;
let saveErrorShown = false;
const listeners = new Set<() => void>();

export async function initStore(): Promise<void> {
  try {
    // one-time migration from localStorage
    const lsVault = localStorage.getItem(VAULT_KEY);
    const lsPlain = localStorage.getItem(PLAIN_KEY);
    if (lsVault) await idbSet(VAULT_KEY, JSON.parse(lsVault));
    else if (lsPlain) await idbSet(PLAIN_KEY, JSON.parse(lsPlain));
    localStorage.removeItem(VAULT_KEY);
    localStorage.removeItem(PLAIN_KEY);

    if (await idbGet<Vault>(VAULT_KEY)) {
      hasVault = true;
      locked = true;
      return;
    }
    const saved = await idbGet<Partial<AppState>>(PLAIN_KEY);
    if (saved) state = merge(saved);
  } catch (e) {
    console.error("Could not load saved data", e);
  }
}

let saveTimer: number | undefined;
function scheduleSave() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void persist(), 300);
}

/** Wait until pending changes are written (used before lock/reload-sensitive actions). */
export async function flush() {
  window.clearTimeout(saveTimer);
  await persist();
}

async function persist() {
  if (locked) return;
  try {
    if (passphrase) {
      await idbSet(VAULT_KEY, await encryptJson(state, passphrase));
      await idbDel(PLAIN_KEY);
      hasVault = true;
    } else {
      await idbSet(PLAIN_KEY, state);
    }
    saveErrorShown = false;
  } catch (e) {
    console.error("Could not save state", e);
    if (!saveErrorShown) {
      // Only once, otherwise this log entry would itself trigger another failing save
      saveErrorShown = true;
      state = { ...state, logs: [{ id: uid(), at: nowIso(), agent: "System" as const, level: "error" as const, message: "Could not save your data in this browser (storage full or blocked, e.g. private mode). Download a backup in Settings." }, ...state.logs] };
      emit();
    }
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
  return passphrase !== null || hasVault;
}

export async function unlock(pass: string): Promise<boolean> {
  const vault = await idbGet<Vault>(VAULT_KEY);
  if (!vault) return true;
  try {
    const data = await decryptJson<AppState>(vault, pass);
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
  await flush();
  emit();
}

export async function disableEncryption() {
  passphrase = null;
  hasVault = false;
  await idbDel(VAULT_KEY);
  await flush();
  emit();
}

export async function lockNow() {
  if (!passphrase) return;
  await flush();
  passphrase = null;
  clearKeyCache();
  locked = true;
  state = emptyState();
  emit();
}

export async function wipeAll() {
  window.clearTimeout(saveTimer);
  await idbDel(PLAIN_KEY);
  await idbDel(VAULT_KEY);
  localStorage.removeItem(PLAIN_KEY);
  localStorage.removeItem(VAULT_KEY);
  passphrase = null;
  locked = false;
  hasVault = false;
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
      next[j.id] = { ...j, description: j.description.slice(0, 4000), foundAt: next[j.id]?.foundAt ?? j.foundAt };
    }
    // keep the newest 600 jobs to stay within browser storage
    const ids = Object.keys(next);
    if (ids.length > 600) {
      const sorted = ids.sort((a, b) => (next[b].foundAt > next[a].foundAt ? 1 : -1));
      const keep = new Set(sorted.slice(0, 600));
      for (const id of ids) if (!keep.has(id) && !s.applications[appIdFor(id)]) delete next[id];
    }
    const matches = { ...s.matches };
    for (const id of Object.keys(matches)) if (!next[id]) delete matches[id];
    return { ...s, jobs: next, matches };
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
