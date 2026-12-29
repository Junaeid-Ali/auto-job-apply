import type { Job, MatchResult, Profile } from "./types";

/** Template cover letter used when no Claude API key is set. */
export function templateCoverLetter(job: Job, profile: Profile, match: MatchResult): string {
  const name = profile.name || "[Your Name]";
  const company = job.company.replace(/\.+$/, "");
  const skills = (match.matchedSkills.length ? match.matchedSkills : profile.skills).slice(0, 4);
  const skillLine = skills.length
    ? `My experience with ${skills.slice(0, -1).join(", ")}${skills.length > 1 ? " and " : ""}${skills[skills.length - 1]} matches what you are looking for.`
    : "My background matches what you are looking for in this role.";
  const exp = profile.yearsExperience
    ? `Over the past ${profile.yearsExperience} year${profile.yearsExperience > 1 ? "s" : ""}`
    : "During my studies and projects";
  const recent = profile.experience[0];
  const recentLine = recent && (recent.title || recent.company)
    ? ` Most recently, I worked${recent.title ? " as " + recent.title : ""}${recent.company ? " at " + recent.company : ""}.`
    : "";

  return `Dear Hiring Manager,

I am writing to apply for the ${job.title} position at ${company}. ${skillLine}

${exp}, I have built practical skills that I can bring to your team from day one.${recentLine} ${profile.summary ? profile.summary.split(/(?<=\.)\s/).slice(0, 2).join(" ") : ""}

I would welcome the chance to discuss how I can contribute to ${company}. Thank you for your time and consideration.

Sincerely,
${name}
${[profile.email, profile.phone].filter(Boolean).join(" | ")}`.replace(/\n{3,}/g, "\n\n").replace(/ +\n/g, "\n");
}
