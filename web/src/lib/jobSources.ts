import type { Job, JobSourceId, Preferences } from "./types";
import { helperSearch } from "./helper";

export const SOURCE_INFO: Record<JobSourceId, { label: string; needsHelper: boolean; site: string }> = {
  remotive: { label: "Remotive", needsHelper: false, site: "https://remotive.com" },
  arbeitnow: { label: "Arbeitnow", needsHelper: false, site: "https://www.arbeitnow.com" },
  jobicy: { label: "Jobicy", needsHelper: false, site: "https://jobicy.com" },
  bdjobs: { label: "BD Jobs", needsHelper: true, site: "https://bdjobs.com" },
  linkedin: { label: "LinkedIn", needsHelper: true, site: "https://www.linkedin.com/jobs" },
};

export function stripHtml(html: string): string {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  return (doc.body.textContent ?? "").replace(/\s+\n/g, "\n").replace(/[ \t]{2,}/g, " ").trim();
}

const now = () => new Date().toISOString();

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${new URL(url).hostname} returned ${res.status}`);
  return res.json() as Promise<T>;
}

interface RemotiveJob {
  id: number; url: string; title: string; company_name: string; tags: string[]; job_type: string;
  publication_date: string; candidate_required_location: string; salary: string; description: string;
}
async function searchRemotive(query: string): Promise<Job[]> {
  const data = await getJson<{ jobs: RemotiveJob[] }>(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}&limit=40`);
  return data.jobs.map((j) => ({
    id: `remotive:${j.id}`,
    source: "remotive",
    title: j.title,
    company: j.company_name,
    location: j.candidate_required_location || "Worldwide",
    remote: true,
    type: j.job_type?.replace("_", "-") ?? "",
    salary: j.salary || undefined,
    url: j.url,
    description: stripHtml(j.description).slice(0, 6000),
    tags: j.tags ?? [],
    postedAt: j.publication_date,
    foundAt: now(),
  }));
}

interface ArbeitnowJob {
  slug: string; company_name: string; title: string; description: string; remote: boolean; url: string;
  tags: string[]; job_types: string[]; location: string; created_at: number;
}
async function searchArbeitnow(query: string): Promise<Job[]> {
  const data = await getJson<{ data: ArbeitnowJob[] }>(`https://www.arbeitnow.com/api/job-board-api`);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return data.data
    .filter((j) => {
      if (!words.length) return true;
      const hay = (j.title + " " + j.tags.join(" ") + " " + j.description.slice(0, 2000)).toLowerCase();
      return words.some((w) => hay.includes(w));
    })
    .map((j) => ({
      id: `arbeitnow:${j.slug}`,
      source: "arbeitnow",
      title: j.title,
      company: j.company_name,
      location: j.location,
      remote: j.remote,
      type: (j.job_types?.[0] ?? "").toLowerCase().replace(" ", "-"),
      url: j.url,
      description: stripHtml(j.description).slice(0, 6000),
      tags: j.tags ?? [],
      postedAt: new Date(j.created_at * 1000).toISOString(),
      foundAt: now(),
    }));
}

interface JobicyJob {
  id: number; url: string; jobTitle: string; companyName: string; jobIndustry: string[]; jobType: string[] | string;
  jobGeo: string; jobExcerpt: string; jobDescription: string; pubDate: string;
  annualSalaryMin?: number; annualSalaryMax?: number; salaryCurrency?: string;
}
async function searchJobicy(query: string): Promise<Job[]> {
  const tag = query.trim() ? `&tag=${encodeURIComponent(query.trim())}` : "";
  const data = await getJson<{ jobs?: JobicyJob[] }>(`https://jobicy.com/api/v2/remote-jobs?count=40${tag}`);
  return (data.jobs ?? []).map((j) => ({
    id: `jobicy:${j.id}`,
    source: "jobicy",
    title: j.jobTitle,
    company: j.companyName,
    location: j.jobGeo || "Anywhere",
    remote: true,
    type: (Array.isArray(j.jobType) ? j.jobType[0] : j.jobType ?? "").toLowerCase(),
    salary: j.annualSalaryMin ? `${j.salaryCurrency ?? "USD"} ${j.annualSalaryMin}–${j.annualSalaryMax ?? ""}` : undefined,
    url: j.url,
    description: stripHtml(j.jobDescription || j.jobExcerpt).slice(0, 6000),
    tags: Array.isArray(j.jobIndustry) ? j.jobIndustry.map(stripHtml) : [],
    postedAt: j.pubDate,
    foundAt: now(),
  }));
}

export interface SearchOutcome {
  jobs: Job[];
  errors: string[];
  perSource: Partial<Record<JobSourceId, number>>;
}

/** Search all selected sources. Sources that need the local helper are skipped if it isn't running. */
export async function searchAll(query: string, prefs: Preferences, helperOnline: boolean, sources?: JobSourceId[]): Promise<SearchOutcome> {
  const list = sources ?? prefs.sources;
  const location = prefs.locations.find((l) => l.toLowerCase() !== "remote") ?? "Bangladesh";
  const tasks: Array<[JobSourceId, Promise<Job[]>]> = [];
  for (const src of list) {
    if (src === "remotive") tasks.push([src, searchRemotive(query)]);
    if (src === "arbeitnow") tasks.push([src, searchArbeitnow(query)]);
    if (src === "jobicy") tasks.push([src, searchJobicy(query)]);
    if ((src === "bdjobs" || src === "linkedin") && helperOnline) tasks.push([src, helperSearch(src, query, location)]);
  }
  const results = await Promise.allSettled(tasks.map((t) => t[1]));
  const out: SearchOutcome = { jobs: [], errors: [], perSource: {} };
  results.forEach((r, i) => {
    const src = tasks[i][0];
    if (r.status === "fulfilled") {
      out.jobs.push(...r.value);
      out.perSource[src] = r.value.length;
    } else {
      out.errors.push(`${SOURCE_INFO[src].label}: ${(r.reason as Error)?.message ?? r.reason}`);
    }
  });
  // Never keep a job whose link isn't a normal web address (defence against bad feed data)
  out.jobs = out.jobs.filter((j) => /^https?:\/\//i.test(j.url));
  if (!helperOnline && list.some((s) => SOURCE_INFO[s].needsHelper)) {
    out.errors.push("BD Jobs and LinkedIn need the Desktop Helper running on your computer (see Settings → Desktop Helper).");
  }
  return out;
}
