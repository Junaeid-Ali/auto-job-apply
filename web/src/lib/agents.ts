// The agent team. Each agent is a small, focused worker; the Orchestrator runs them in order.
//   Scout   → finds new jobs from every selected source
//   Matcher → scores each job against the profile (rules, optionally refined by Claude)
//   Writer  → drafts a tailored cover letter for each good match and puts it in the review queue
//   Applier → sends approved applications to the Desktop Helper (or opens the apply page)
//   Tracker → flags applications that need a follow-up
import { addLog, appIdFor, appliedToday, createApplication, getState, setMatches, updateApplication, upsertJobs, nowIso, setState } from "./store";
import { searchAll } from "./jobSources";
import { scoreJob } from "./matcher";
import { aiCoverLetter, aiScore, friendlyError, hasAi } from "./ai";
import { templateCoverLetter } from "./coverLetter";
import { helperApply, helperHealth } from "./helper";
import { notify } from "./notify";
import type { Application, Job, MatchResult } from "./types";

let running = false;
export const isRunning = () => running;

export function searchQueries(): string[] {
  const s = getState();
  const q = [...s.preferences.keywords];
  if (!q.length && s.profile.headline) q.push(s.profile.headline.split(/[|,–-]/)[0].trim());
  if (!q.length) q.push(...s.profile.skills.slice(0, 2));
  return Array.from(new Set(q.map((x) => x.trim()).filter(Boolean))).slice(0, 4);
}

// ---------- Scout ----------
export async function scout(queries = searchQueries()): Promise<Job[]> {
  const s = getState();
  if (!queries.length) {
    addLog("Scout", "warn", "No keywords yet. Upload your CV or add the job you want on your Profile.");
    return [];
  }
  const helperOnline = !!(await helperHealth());
  addLog("Scout", "info", `Searching ${s.preferences.sources.length} sources for: ${queries.join(", ")}${helperOnline ? "" : " (Desktop Helper offline: BD Jobs/LinkedIn skipped)"}`);
  const found: Job[] = [];
  for (const q of queries) {
    const res = await searchAll(q, s.preferences, helperOnline);
    found.push(...res.jobs);
    for (const e of res.errors) addLog("Scout", "warn", e);
  }
  const unique = Array.from(new Map(found.map((j) => [j.id, j])).values());
  const added = upsertJobs(unique);
  addLog("Scout", "success", `Found ${unique.length} jobs (${added} new).`);
  return unique;
}

// ---------- Matcher ----------
export function matchAll(jobs?: Job[]): Record<string, MatchResult> {
  const s = getState();
  const list = jobs ?? Object.values(s.jobs);
  const out: Record<string, MatchResult> = {};
  for (const j of list) {
    const prev = s.matches[j.id];
    out[j.id] = prev?.ai ? prev : scoreJob(j, s.profile, s.preferences);
  }
  setMatches(out);
  const good = Object.values(out).filter((m) => m.score >= s.preferences.minMatchScore).length;
  addLog("Matcher", "success", `Scored ${list.length} jobs; ${good} are at or above your ${s.preferences.minMatchScore}% threshold.`);
  return out;
}

export async function deepMatch(job: Job): Promise<MatchResult> {
  const m = await aiScore(job, getState().profile);
  setMatches({ [job.id]: m });
  addLog("Matcher", "info", `AI re-scored “${job.title}” at ${job.company}: ${m.score}%`);
  return m;
}

// ---------- Writer ----------
export async function writeLetter(job: Job, match: MatchResult): Promise<{ text: string; ai: boolean }> {
  const profile = getState().profile;
  if (hasAi()) {
    try {
      return { text: await aiCoverLetter(job, profile, match), ai: true };
    } catch (e) {
      addLog("Writer", "warn", `AI letter failed (${friendlyError(e)}); used the template instead.`);
    }
  }
  return { text: templateCoverLetter(job, profile, match), ai: false };
}

export async function queueJob(job: Job, match?: MatchResult): Promise<Application> {
  const s = getState();
  const existing = s.applications[appIdFor(job.id)] ?? Object.values(s.applications).find((a) => dupKey(a.job) === dupKey(job));
  if (existing) return existing;
  const m = match ?? s.matches[job.id] ?? scoreJob(job, s.profile, s.preferences);
  const letter = await writeLetter(job, m);
  const auto = s.preferences.autoApproveAbove > 0 && m.score >= s.preferences.autoApproveAbove;
  const app = createApplication(job, m, letter.text, letter.ai, auto ? "approved" : "ready");
  addLog("Writer", "success", `${letter.ai ? "AI" : "Template"} cover letter for “${job.title}” at ${job.company} → ${auto ? "auto-approved" : "ready for your review"}.`);
  return app;
}

async function writer(maxNew: number): Promise<number> {
  const s = getState();
  const dismissed = new Set(s.dismissedJobs);
  const seenKeys = new Set(Object.values(s.applications).map((a) => dupKey(a.job)));
  const candidates = Object.values(s.jobs)
    .filter((j) => !dismissed.has(j.id) && !s.applications[appIdFor(j.id)] && !seenKeys.has(dupKey(j)))
    .map((j) => ({ j, m: s.matches[j.id] }))
    .filter((x) => x.m && x.m.score >= s.preferences.minMatchScore)
    .sort((a, b) => b.m.score - a.m.score)
    .slice(0, maxNew);
  for (const { j, m } of candidates) {
    seenKeys.add(dupKey(j));
    await queueJob(j, m);
  }
  if (!candidates.length) addLog("Writer", "info", "No new matches above your threshold to prepare.");
  return candidates.length;
}

/** Same job posted on two boards → same key, so we never apply twice. */
export function dupKey(j: Job): string {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  return norm(j.company) + "|" + norm(j.title);
}

// ---------- Applier ----------
export function openForManualApply(app: Application) {
  window.open(app.job.url, "_blank", "noopener");
  void navigator.clipboard?.writeText(app.coverLetter).catch(() => {});
  updateApplication(app.id, { applyMethod: "manual", notes: app.notes || `Opened for manual apply on ${new Date().toLocaleDateString()}` });
  addLog("Applier", "info", `Opened “${app.job.title}” for you to apply manually (cover letter copied).`);
}

export async function applyOne(app: Application, opts: { autoSubmit: boolean }): Promise<string> {
  const s = getState();
  if (appliedToday(s) >= s.preferences.dailyApplyLimit) {
    const msg = `Daily limit of ${s.preferences.dailyApplyLimit} applications reached. The rest will wait until tomorrow.`;
    addLog("Applier", "warn", msg);
    return msg;
  }
  const helper = await helperHealth();
  if (!helper) {
    // No helper: open the posting so the user can apply themselves. It stays "approved"
    // until they confirm with "Mark as applied", so we never claim an application we didn't send.
    openForManualApply(app);
    return "Opened the job page in a new tab. Your cover letter is copied: paste it there, then click “Mark as applied”.";
  }
  addLog("Applier", "info", `Desktop Helper is applying to “${app.job.title}” at ${app.job.company}…`);
  try {
    const r = await helperApply(app.job, s.profile, app.coverLetter, opts.autoSubmit);
    for (const step of r.steps) addLog("Applier", "info", "· " + step);
    if (r.status === "submitted") {
      updateApplication(app.id, { status: "applied", applyMethod: "helper" });
      addLog("Applier", "success", `Submitted: ${app.job.title} at ${app.job.company}`);
    } else if (r.status === "filled" || r.status === "needs_user") {
      updateApplication(app.id, { status: "applied", applyMethod: "helper-assisted", notes: r.message });
      addLog("Applier", "warn", `${r.message} (finish it in the helper's browser window)`);
    } else {
      addLog("Applier", "error", `Could not apply: ${r.message}`);
    }
    return r.message;
  } catch (e) {
    addLog("Applier", "error", `Helper error: ${friendlyError(e)}`);
    return friendlyError(e);
  }
}

async function applier(): Promise<number> {
  const s = getState();
  const approved = Object.values(s.applications).filter((a) => a.status === "approved");
  if (!approved.length) return 0;
  const helper = await helperHealth();
  if (!helper) {
    addLog("Applier", "info", `${approved.length} approved application(s) are waiting. Start the Desktop Helper to send them automatically, or open each one from Applications → To send.`);
    return 0;
  }
  let n = 0;
  for (const a of approved) {
    if (appliedToday(getState()) >= s.preferences.dailyApplyLimit) {
      addLog("Applier", "warn", "Daily application limit reached.");
      break;
    }
    await applyOne(a, { autoSubmit: getState().settings.helperAutoSubmit !== false });
    n++;
  }
  return n;
}

// ---------- Tracker ----------
export function tracker(): number {
  const s = getState();
  const due = Object.values(s.applications).filter(
    (a) => a.status === "applied" && a.followUpDue && new Date(a.followUpDue) < new Date(),
  );
  if (due.length) {
    addLog("Tracker", "warn", `${due.length} application(s) were sent over a week ago with no update. Consider a polite follow-up: ${due.slice(0, 3).map((a) => a.job.company).join(", ")}${due.length > 3 ? "…" : ""}`);
  } else {
    addLog("Tracker", "info", "No follow-ups needed right now.");
  }
  return due.length;
}

// ---------- Orchestrator ----------
export interface RunSummary {
  found: number;
  prepared: number;
  applied: number;
  followUps: number;
}

export async function runPipeline(reason = "manual"): Promise<RunSummary | null> {
  if (running) return null;
  running = true;
  const s = getState();
  addLog("System", "info", `Agent run started (${reason}).`);
  try {
    if (!s.profile.skills.length && !s.preferences.keywords.length) {
      addLog("System", "warn", "Upload a resume or add keywords first so the agents know what to look for.");
      return null;
    }
    const jobs = await scout();
    matchAll(jobs);
    const left = Math.max(0, s.preferences.dailyApplyLimit * 2 - Object.values(getState().applications).filter((a) => a.status === "ready").length);
    const prepared = await writer(Math.min(left, 10));
    const applied = await applier();
    const followUps = tracker();
    setState((st) => ({ ...st, settings: { ...st.settings, lastAutopilotRun: nowIso() } }));
    addLog("System", "success", `Run finished: ${jobs.length} jobs scanned, ${prepared} prepared for review, ${applied} applied.`);
    if (prepared > 0) notify("New job matches ready", `${prepared} application(s) are waiting for your review.`);
    return { found: jobs.length, prepared, applied, followUps };
  } catch (e) {
    addLog("System", "error", "Agent run failed: " + friendlyError(e));
    return null;
  } finally {
    running = false;
  }
}

/** Autopilot: run once a day while the site is open (checked every 10 minutes). */
export function startAutopilot() {
  const tick = () => {
    const s = getState();
    if (!s.preferences.autopilot) return;
    const last = s.settings.lastAutopilotRun ? new Date(s.settings.lastAutopilotRun).getTime() : 0;
    if (Date.now() - last > 23 * 3600e3) void runPipeline("daily autopilot");
  };
  const first = window.setTimeout(tick, 5000);
  const every = window.setInterval(tick, 10 * 60e3);
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
