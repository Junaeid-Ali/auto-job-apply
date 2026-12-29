// Claude API access. Each user brings their own API key, which is kept only in their
// own browser (and encrypted if they set a passphrase). Without a key the app falls back
// to built-in rules and templates, so every feature still works.
import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessage, BetaFallbacksParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { getState } from "./store";
import type { Job, MatchResult, Profile } from "./types";

export const MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5 (best quality, default)" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (faster, cheaper)" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 (cheapest)" },
];

export function hasAi(): boolean {
  return getState().settings.anthropicApiKey.trim().startsWith("sk-ant-");
}

export function client(): Anthropic {
  const key = getState().settings.anthropicApiKey.trim();
  if (!key) throw new Error("Add your Claude API key in Settings to use AI features.");
  // The key belongs to the person using the app and never leaves their browser except
  // to call api.anthropic.com directly, so browser use is intended here.
  return new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true });
}

export function model(): string {
  return getState().settings.model || "claude-opus-5-5";
}

/** Server-side refusal fallback; Haiku has no server-side fallback. */
export function fallbackParams(): { betas?: string[]; fallbacks?: BetaFallbacksParam } {
  if (model().startsWith("claude-haiku")) return {};
  return { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };
}

export function friendlyError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "Your Claude API key was rejected. Check it in Settings.";
  if (e instanceof Anthropic.PermissionDeniedError) return "This API key does not have access to the selected model.";
  if (e instanceof Anthropic.RateLimitError) return "Claude rate limit reached. Wait a minute and try again.";
  if (e instanceof Anthropic.BadRequestError) return "Claude rejected the request: " + e.message;
  if (e instanceof Anthropic.APIConnectionError) return "Could not reach the Claude API. Check your internet connection.";
  if (e instanceof Anthropic.APIError) return "Claude API error: " + e.message;
  return e instanceof Error ? e.message : String(e);
}

function textOf(msg: BetaMessage): string {
  if (msg.stop_reason === "refusal") throw new Error("Claude declined this request.");
  return msg.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
}

async function structured<T>(system: string, user: string, schema: Record<string, unknown>, maxTokens = 4000): Promise<T> {
  const msg = await client().beta.messages.create({
    model: model(),
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: user }],
    output_config: { effort: "low", format: { type: "json_schema", schema } },
    ...fallbackParams(),
  });
  if (msg.stop_reason === "max_tokens") throw new Error("The AI response was cut off. Try again.");
  return JSON.parse(textOf(msg)) as T;
}

// ---------- profile extraction ----------

const PROFILE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "email", "phone", "location", "headline", "summary", "skills", "yearsExperience", "experience", "education"],
  properties: {
    name: { type: "string" },
    email: { type: "string" },
    phone: { type: "string" },
    location: { type: "string" },
    headline: { type: "string", description: "Short professional headline, e.g. 'Frontend Developer'" },
    summary: { type: "string", description: "2-4 sentence professional summary" },
    skills: { type: "array", items: { type: "string" }, description: "Distinct hard and soft skills, canonical names" },
    yearsExperience: { type: "number" },
    experience: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "company", "period", "summary"],
        properties: { title: { type: "string" }, company: { type: "string" }, period: { type: "string" }, summary: { type: "string" } },
      },
    },
    education: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["degree", "institution", "year"],
        properties: { degree: { type: "string" }, institution: { type: "string" }, year: { type: "string" } },
      },
    },
  },
} as const;

export async function aiParseProfile(text: string): Promise<Partial<Profile>> {
  return structured<Partial<Profile>>(
    "You extract structured candidate profiles from resumes, LinkedIn profile PDFs and BD Jobs CVs. Use only facts in the document. Use an empty string or empty list when something is missing. Estimate yearsExperience from the work history dates.",
    `Extract the profile from this document:\n\n<document>\n${text.slice(0, 60000)}\n</document>`,
    PROFILE_SCHEMA,
    8000,
  );
}

// ---------- cover letters ----------

function profileBrief(p: Profile): string {
  return [
    `Name: ${p.name}`,
    `Headline: ${p.headline}`,
    `Location: ${p.location}`,
    `Years of experience: ${p.yearsExperience}`,
    `Skills: ${p.skills.join(", ")}`,
    `Summary: ${p.summary}`,
    `Experience:\n${p.experience.map((e) => `- ${e.title} at ${e.company} (${e.period}): ${e.summary}`).join("\n")}`,
    `Education:\n${p.education.map((e) => `- ${e.degree}, ${e.institution} ${e.year}`).join("\n")}`,
    `Contact: ${p.email} ${p.phone}`,
  ].join("\n");
}

export async function aiCoverLetter(job: Job, profile: Profile, match: MatchResult): Promise<string> {
  const msg = await client().beta.messages.create({
    model: model(),
    max_tokens: 2000,
    system:
      "You write short, specific, honest cover letters (150-230 words) for job applications. Never invent experience, employers, degrees or numbers that are not in the candidate profile. Connect 2-3 of the candidate's real strengths to the job's needs. Plain text only, no markdown, no placeholders in brackets. End with the candidate's name and contact line.",
    messages: [
      {
        role: "user",
        content: `<candidate>\n${profileBrief(profile)}\n</candidate>\n\n<job>\nTitle: ${job.title}\nCompany: ${job.company}\nLocation: ${job.location}\nMatched skills: ${match.matchedSkills.join(", ")}\n\n${job.description.slice(0, 8000)}\n</job>\n\nWrite the cover letter.`,
      },
    ],
    output_config: { effort: "low" },
    ...fallbackParams(),
  });
  return textOf(msg);
}

// ---------- AI match refinement ----------

const SCORE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["score", "matchedSkills", "missingSkills", "reasons"],
  properties: {
    score: { type: "integer", description: "0-100 fit of candidate for this job" },
    matchedSkills: { type: "array", items: { type: "string" } },
    missingSkills: { type: "array", items: { type: "string" } },
    reasons: { type: "array", items: { type: "string" }, description: "3-5 short reasons" },
  },
} as const;

export async function aiScore(job: Job, profile: Profile): Promise<MatchResult> {
  const r = await structured<MatchResult>(
    "You are a careful recruiter. Rate how well the candidate fits the job from 0 to 100. Consider required skills, seniority, years of experience, location and work authorisation limits. Be realistic: 80+ means a strong, likely interview.",
    `<candidate>\n${profileBrief(profile)}\n</candidate>\n<job>\n${job.title} at ${job.company} (${job.location}, ${job.remote ? "remote" : "on-site"})\n${job.description.slice(0, 8000)}\n</job>`,
    SCORE_SCHEMA,
  );
  return { ...r, score: Math.max(0, Math.min(100, Math.round(r.score))), ai: true };
}
