// Client for the optional Desktop Helper (helper/ folder) that runs on the user's own
// computer at http://localhost:4317. It searches BD Jobs / LinkedIn public listings and
// drives a real browser to fill in and submit applications. Passwords never touch this site.
import { getState } from "./store";
import type { Job, Profile } from "./types";

export interface HelperHealth {
  ok: boolean;
  version: string;
  browserReady: boolean;
  sessions: { linkedin: boolean; bdjobs: boolean };
}

function base() {
  return getState().settings.helperUrl.replace(/\/$/, "");
}

async function call<T>(path: string, init?: RequestInit, timeoutMs = 20000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(base() + path, {
      ...init,
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body as { error?: string }).error ?? `Helper error ${res.status}`);
    return body as T;
  } finally {
    clearTimeout(t);
  }
}

export async function helperHealth(): Promise<HelperHealth | null> {
  try {
    return await call<HelperHealth>("/health", undefined, 2500);
  } catch {
    return null;
  }
}

export async function helperSearch(source: "bdjobs" | "linkedin", query: string, location: string, limit = 25): Promise<Job[]> {
  const q = new URLSearchParams({ q: query, location, limit: String(limit) });
  const res = await call<{ jobs: Job[] }>(`/jobs/${source}?${q}`, undefined, 90000);
  return res.jobs;
}

export async function helperLogin(site: "linkedin" | "bdjobs"): Promise<{ message: string }> {
  return call(`/session/${site}/login`, { method: "POST", body: "{}" }, 15000);
}

export interface ApplyResult {
  status: "submitted" | "filled" | "needs_user" | "failed";
  message: string;
  steps: string[];
}

export async function helperApply(job: Job, profile: Profile, coverLetter: string, autoSubmit: boolean): Promise<ApplyResult> {
  return call<ApplyResult>(
    "/apply",
    {
      method: "POST",
      body: JSON.stringify({
        job: { url: job.url, title: job.title, company: job.company, source: job.source },
        profile: {
          name: profile.name,
          email: profile.email,
          phone: profile.phone,
          location: profile.location,
          headline: profile.headline,
          linkedin: profile.links.linkedin ?? "",
          portfolio: profile.links.portfolio ?? profile.links.github ?? "",
          yearsExperience: profile.yearsExperience,
          resumeFileName: profile.resumeFileName ?? "resume.pdf",
          resumeDataUrl: profile.resumeDataUrl ?? "",
        },
        coverLetter,
        autoSubmit,
        expectedSalary: getState().preferences.minSalary || undefined,
      }),
    },
    240000,
  );
}
