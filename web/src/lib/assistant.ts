// Career Assistant chatbot. With a Claude API key it is a tool-using agent that can search
// jobs, score them, prepare applications and change preferences for the user. Without a key
// it understands a set of simple commands.
import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import type { BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { client, fallbackParams, friendlyError, hasAi, model } from "./ai";
import { deepMatch, matchAll, queueJob, runPipeline, scout, searchQueries } from "./agents";
import { normTitle } from "./matcher";
import { addLog, appliedToday, getState, setState, updateApplication } from "./store";
import type { AppStatus, ChatMessage, Job } from "./types";

const STATUSES: AppStatus[] = ["ready", "approved", "applied", "viewed", "interview", "offer", "rejected", "skipped"];

function topMatches(minScore = 0, limit = 10, jobs?: Job[]) {
  const s = getState();
  return (jobs ?? Object.values(s.jobs))
    .filter((j) => !s.dismissedJobs.includes(j.id))
    .map((j) => ({ j, m: s.matches[j.id] }))
    .filter((x) => x.m && x.m.score >= minScore)
    .sort((a, b) => b.m.score - a.m.score)
    .slice(0, limit)
    .map(({ j, m }) => ({ job_id: j.id, title: j.title, company: j.company, location: j.location, remote: j.remote, score: m.score, source: j.source, url: j.url }));
}

/** Search results: jobs whose title matches the query come first, then by match score. */
function rankForQuery(jobs: Job[], query: string, limit: number) {
  const words = normTitle(query).split(" ").filter((w) => w.length > 1);
  const s = getState();
  return jobs
    .map((j) => {
      const t = normTitle(j.title);
      const hits = words.filter((w) => t.includes(w)).length;
      return { j, rel: words.length ? hits / words.length : 0, score: s.matches[j.id]?.score ?? 0 };
    })
    .sort((a, b) => b.rel - a.rel || b.score - a.score)
    .slice(0, limit)
    .map(({ j, score }) => ({ job_id: j.id, title: j.title, company: j.company, location: j.location, remote: j.remote, score, source: j.source, url: j.url }));
}

function stats() {
  const s = getState();
  const apps = Object.values(s.applications);
  const by: Record<string, number> = {};
  for (const a of apps) by[a.status] = (by[a.status] ?? 0) + 1;
  return {
    jobs_found: Object.keys(s.jobs).length,
    applications_by_status: by,
    applied_today: appliedToday(s),
    daily_limit: s.preferences.dailyApplyLimit,
    min_match_score: s.preferences.minMatchScore,
  };
}

function buildTools(used: string[]) {
  const track = <T,>(name: string, fn: () => Promise<T> | T) => async () => {
    used.push(name);
    return JSON.stringify(await fn());
  };
  return [
    betaTool({
      name: "get_profile",
      description: "Get the user's job-seeker profile: name, headline, skills, experience, education and preferences.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      run: () => track("get_profile", () => {
        const s = getState();
        const { resumeDataUrl: _omit, ...profile } = s.profile;
        return { profile, preferences: s.preferences };
      })(),
    }),
    betaTool({
      name: "get_stats",
      description: "Get counts of jobs found and applications per status, and today's application count vs the daily limit.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      run: () => track("get_stats", stats)(),
    }),
    betaTool({
      name: "search_jobs",
      description: "Search all enabled job sources (Remotive, Arbeitnow, Jobicy, and BD Jobs/LinkedIn if the Desktop Helper runs) for a query, score the results against the profile and return the best matches.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Job title or skill, e.g. 'react developer'" },
          remote_only: { type: "boolean" },
          limit: { type: "integer", minimum: 1, maximum: 25 },
        },
        required: ["query"],
        additionalProperties: false,
      },
      run: (input) => track("search_jobs", async () => {
        const jobs = await scout([input.query]);
        matchAll(jobs);
        const filtered = input.remote_only ? jobs.filter((j) => j.remote) : jobs;
        return { total_found: jobs.length, top: rankForQuery(filtered, input.query, input.limit ?? 10) };
      })(),
    }),
    betaTool({
      name: "list_matches",
      description: "List already-found jobs sorted by match score.",
      inputSchema: {
        type: "object",
        properties: { min_score: { type: "integer", minimum: 0, maximum: 100 }, limit: { type: "integer", minimum: 1, maximum: 30 } },
        additionalProperties: false,
      },
      run: (input) => track("list_matches", () => topMatches(input.min_score ?? 0, input.limit ?? 10))(),
    }),
    betaTool({
      name: "explain_match",
      description: "Get the full job description, matched and missing skills and scoring reasons for one job. Set deep=true to have the AI re-score it more carefully.",
      inputSchema: {
        type: "object",
        properties: { job_id: { type: "string" }, deep: { type: "boolean" } },
        required: ["job_id"],
        additionalProperties: false,
      },
      run: (input) => track("explain_match", async () => {
        const s = getState();
        const job = s.jobs[input.job_id];
        if (!job) throw new Error("Unknown job_id");
        const m = input.deep ? await deepMatch(job) : s.matches[job.id];
        return { job: { ...job, description: job.description.slice(0, 3000) }, match: m };
      })(),
    }),
    betaTool({
      name: "prepare_application",
      description: "Write a tailored cover letter for a job and put the application in the user's review queue. It is NOT sent until the user approves it.",
      inputSchema: { type: "object", properties: { job_id: { type: "string" } }, required: ["job_id"], additionalProperties: false },
      run: (input) => track("prepare_application", async () => {
        const job = getState().jobs[input.job_id];
        if (!job) throw new Error("Unknown job_id");
        const app = await queueJob(job);
        return { application_id: app.id, status: app.status, cover_letter: app.coverLetter };
      })(),
    }),
    betaTool({
      name: "list_applications",
      description: "List the user's applications, optionally filtered by status.",
      inputSchema: {
        type: "object",
        properties: { status: { type: "string", enum: STATUSES } },
        additionalProperties: false,
      },
      run: (input) => track("list_applications", () =>
        Object.values(getState().applications)
          .filter((a) => !input.status || a.status === input.status)
          .slice(0, 30)
          .map((a) => ({ application_id: a.id, title: a.job.title, company: a.job.company, status: a.status, score: a.match.score, applied_at: a.appliedAt })),
      )(),
    }),
    betaTool({
      name: "set_application_status",
      description: "Change an application's status. Use 'approved' only when the user explicitly says to approve/apply to it; approved applications are sent by the Applier agent. Use interview/offer/rejected when the user reports news from an employer.",
      inputSchema: {
        type: "object",
        properties: { application_id: { type: "string" }, status: { type: "string", enum: STATUSES } },
        required: ["application_id", "status"],
        additionalProperties: false,
      },
      run: (input) => track("set_application_status", () => {
        if (!getState().applications[input.application_id]) throw new Error("Unknown application_id");
        updateApplication(input.application_id, { status: input.status as AppStatus });
        return { ok: true };
      })(),
    }),
    betaTool({
      name: "update_preferences",
      description: "Update the user's job search preferences. Only include fields the user asked to change.",
      inputSchema: {
        type: "object",
        properties: {
          keywords: { type: "array", items: { type: "string" } },
          locations: { type: "array", items: { type: "string" } },
          work_mode: { type: "string", enum: ["any", "remote", "onsite", "hybrid"] },
          min_match_score: { type: "integer", minimum: 0, maximum: 100 },
          daily_apply_limit: { type: "integer", minimum: 1, maximum: 50 },
          blocked_companies: { type: "array", items: { type: "string" } },
        },
        additionalProperties: false,
      },
      run: (input) => track("update_preferences", () => {
        setState((s) => ({
          ...s,
          preferences: {
            ...s.preferences,
            ...(input.keywords ? { keywords: input.keywords } : {}),
            ...(input.locations ? { locations: input.locations } : {}),
            ...(input.work_mode ? { workMode: input.work_mode } : {}),
            ...(input.min_match_score !== undefined ? { minMatchScore: input.min_match_score } : {}),
            ...(input.daily_apply_limit !== undefined ? { dailyApplyLimit: input.daily_apply_limit } : {}),
            ...(input.blocked_companies ? { blockedCompanies: input.blocked_companies } : {}),
          },
        }));
        matchAll();
        return { ok: true, preferences: getState().preferences };
      })(),
    }),
    betaTool({
      name: "run_agents",
      description: "Run the full agent pipeline now: Scout finds jobs, Matcher scores them, Writer prepares cover letters for good matches, Applier sends already-approved applications, Tracker checks follow-ups.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      run: () => track("run_agents", async () => (await runPipeline("assistant")) ?? { note: "A run is already in progress or the profile is empty." })(),
    }),
  ];
}

const SYSTEM = `You are the Career Assistant inside "AutoApply", a job application helper used mostly by job seekers in Bangladesh (BD Jobs, LinkedIn) and remote job seekers.
You can use tools to read the user's profile, search and score jobs, prepare applications (cover letter + review queue), change preferences and run the agent team.
Rules:
- Never claim an application was submitted unless a tool result says so. Preparing an application only puts it in the review queue.
- Only approve applications when the user clearly asks you to.
- Give honest, practical career advice: CV tips, interview preparation, skill gaps, salary ranges in Bangladesh when asked.
- Keep replies short and friendly. Use simple English; the user may write in Bangla or Banglish, so reply in the same language they use.
- When listing jobs, show title, company, score and a short reason.`;

export async function askAssistant(history: ChatMessage[], userText: string): Promise<{ text: string; tools: string[] }> {
  if (!hasAi()) return offlineAssistant(userText);
  const used: string[] = [];
  // The API needs the conversation to start with a user turn and alternate roles
  const past = history.slice(-16).filter((m) => m.text.trim());
  while (past.length && past[0].role !== "user") past.shift();
  const messages: BetaMessageParam[] = [];
  for (const m of [...past, { role: "user" as const, text: userText }]) {
    const last = messages[messages.length - 1];
    if (last && last.role === m.role) last.content = `${last.content as string}\n\n${m.text}`;
    else messages.push({ role: m.role, content: m.text });
  }
  try {
    const final = await client().beta.messages.toolRunner({
      model: model(),
      max_tokens: 8000,
      max_iterations: 10,
      system: SYSTEM,
      tools: buildTools(used),
      messages,
      output_config: { effort: "low" },
      ...fallbackParams(),
    });
    if (final.stop_reason === "refusal") return { text: "Sorry, I can't help with that request.", tools: used };
    const text = final.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    return { text: text || "Done.", tools: used };
  } catch (e) {
    addLog("Assistant", "error", friendlyError(e));
    return { text: "⚠️ " + friendlyError(e), tools: used };
  }
}

// ---------- offline mode (no API key) ----------

async function offlineAssistant(text: string): Promise<{ text: string; tools: string[] }> {
  let t = text.toLowerCase().trim();
  // Bangla / Banglish: "চাকরি খুঁজে দাও", "react er chakri khujo" → search with the user's keywords
  if (/খুঁজ|খোঁজ|khuj|khoj/.test(t) || (/চাকরি|chakri/.test(t) && !/stat|কত/.test(t))) {
    const latin = t.replace(/[^a-z0-9+#. ]/g, " ").replace(/\b(amar|amake|jonno|er|chakri|kaj|khujo|khuje|dao|daw|khojo|ekta|kichu)\b/g, " ").trim();
    t = "find " + (latin || searchQueries()[0] || "developer") + " jobs";
  }
  const search = t.match(/(?:find|search|look for)\s+(?:me\s+)?(?:some\s+)?(.+?)\s*(?:jobs?)?$/);
  if (search && search[1]) {
    const q = search[1].replace(/\b(remote|jobs?)\b/g, "").trim() || search[1];
    const jobs = await scout([q]);
    matchAll(jobs);
    const top = rankForQuery(t.includes("remote") ? jobs.filter((j) => j.remote) : jobs, q, 6);
    if (!top.length) return { text: `I couldn't find jobs for “${q}”. Try a different keyword.`, tools: ["search_jobs"] };
    return {
      text: `Here are the best matches for “${q}”:\n\n${top.map((x, i) => `${i + 1}. **${x.title}** at ${x.company} (${x.location}) — ${x.score}% match`).join("\n")}\n\nOpen the **Jobs** page to prepare an application.`,
      tools: ["search_jobs"],
    };
  }
  if (/stat|how many|progress|summary|কত|অবস্থা/.test(t)) {
    const s = stats();
    const by = Object.entries(s.applications_by_status).map(([k, v]) => `${k}: ${v}`).join(", ") || "none yet";
    return { text: `📊 Jobs found: ${s.jobs_found}\nApplications: ${by}\nApplied today: ${s.applied_today}/${s.daily_limit}`, tools: ["get_stats"] };
  }
  if (/match|best|top/.test(t)) {
    const top = topMatches(getState().preferences.minMatchScore, 8);
    return {
      text: top.length ? `Your top matches:\n\n${top.map((x, i) => `${i + 1}. **${x.title}** at ${x.company} — ${x.score}%`).join("\n")}` : "No matches above your threshold yet. Try “find react jobs”.",
      tools: ["list_matches"],
    };
  }
  if (/run|start|autopilot|agent/.test(t)) {
    const r = await runPipeline("assistant");
    return { text: r ? `✅ Agents finished: ${r.found} jobs scanned, ${r.prepared} applications prepared for your review, ${r.applied} sent.` : "The agents are already running, or your profile is empty.", tools: ["run_agents"] };
  }
  return {
    text: `I'm running in **basic mode** (no Claude API key). I understand commands like:\n\n• “find react developer jobs” (or “চাকরি খুঁজে দাও”)\n• “show my best matches”\n• “stats”\n• “run agents”\n\nAdd a Claude API key in **Settings** and I can hold a real conversation, give career advice, write cover letters and do multi-step tasks for you.`,
    tools: [],
  };
}
