export type ProfileSource = "resume" | "linkedin" | "bdjobs" | "manual";

export interface Experience {
  title: string;
  company: string;
  period: string;
  summary: string;
}

export interface Education {
  degree: string;
  institution: string;
  year: string;
}

export interface Profile {
  name: string;
  email: string;
  phone: string;
  location: string;
  headline: string;
  summary: string;
  skills: string[];
  yearsExperience: number;
  experience: Experience[];
  education: Education[];
  links: { linkedin?: string; bdjobs?: string; portfolio?: string; github?: string };
  sources: ProfileSource[];
  resumeFileName?: string;
  /** Base64 data URL of the uploaded resume, so the local helper can attach it. */
  resumeDataUrl?: string;
  updatedAt?: string;
}

export type JobType = "any" | "full-time" | "part-time" | "contract" | "internship";
export type WorkMode = "any" | "remote" | "onsite" | "hybrid";

export interface Preferences {
  keywords: string[];
  locations: string[];
  workMode: WorkMode;
  jobType: JobType;
  minSalary: number;
  minMatchScore: number;
  dailyApplyLimit: number;
  blockedCompanies: string[];
  sources: JobSourceId[];
  autopilot: boolean;
  autoApproveAbove: number; // 0 = never auto-approve; review queue always used otherwise
}

export type JobSourceId = "remotive" | "arbeitnow" | "jobicy" | "bdjobs" | "linkedin";

export interface Job {
  id: string; // source:externalId
  source: JobSourceId;
  title: string;
  company: string;
  location: string;
  remote: boolean;
  type: string;
  salary?: string;
  url: string;
  description: string;
  tags: string[];
  postedAt?: string;
  foundAt: string;
}

export interface MatchResult {
  score: number; // 0..100
  matchedSkills: string[];
  missingSkills: string[];
  reasons: string[];
  ai?: boolean;
}

export type AppStatus =
  | "ready" // in review queue, waiting for user
  | "approved" // user approved, waiting for applier
  | "applied"
  | "viewed"
  | "interview"
  | "offer"
  | "rejected"
  | "skipped";

export interface Application {
  id: string;
  jobId: string;
  job: Job;
  match: MatchResult;
  coverLetter: string;
  coverLetterAi: boolean;
  status: AppStatus;
  createdAt: string;
  appliedAt?: string;
  updatedAt: string;
  applyMethod?: "helper" | "manual" | "helper-assisted";
  notes: string;
  followUpDue?: string;
}

export type AgentName = "Scout" | "Matcher" | "Writer" | "Applier" | "Tracker" | "Assistant" | "System";

export interface AgentLog {
  id: string;
  at: string;
  agent: AgentName;
  level: "info" | "success" | "warn" | "error";
  message: string;
}

export interface Settings {
  anthropicApiKey: string;
  model: string;
  helperUrl: string;
  notifications: boolean;
  lastAutopilotRun?: string;
  onboarded: boolean;
  /** Desktop Helper presses the final Submit button (default on). */
  helperAutoSubmit?: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  at: string;
  tools?: string[];
}

export interface AppState {
  version: 1;
  profile: Profile;
  preferences: Preferences;
  jobs: Record<string, Job>;
  matches: Record<string, MatchResult>;
  applications: Record<string, Application>;
  dismissedJobs: string[];
  logs: AgentLog[];
  chat: ChatMessage[];
  settings: Settings;
}
