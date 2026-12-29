import type { Job, MatchResult, Preferences, Profile } from "./types";
import { extractSkills } from "./skills";

const lc = (s: string) => s.toLowerCase();

/** Normalise job-title wording so "Front-end Engineer" and "Frontend Developer" compare equal. */
export function normTitle(s: string): string {
  return lc(s)
    .replace(/front[\s-]?end/g, "frontend")
    .replace(/back[\s-]?end/g, "backend")
    .replace(/full[\s-]?stack/g, "fullstack")
    .replace(/\b(software )?(engineer|programmer|dev)\b/g, "developer")
    .replace(/\bsr\.?(?=\s)/g, "senior")
    .replace(/\bjr\.?(?=\s)/g, "junior")
    .replace(/[^a-z0-9+#. ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Rule-based match score (0-100). Used always; AI can refine it on request. */
export function scoreJob(job: Job, profile: Profile, prefs: Preferences): MatchResult {
  const reasons: string[] = [];
  const text = `${job.title}\n${job.tags.join(", ")}\n${job.description}`;
  const jobSkills = Array.from(new Set([...extractSkills(text), ...job.tags.flatMap((t) => extractSkills(t))]));
  const mine = new Set(profile.skills.map(lc));
  const matchedSkills = jobSkills.filter((s) => mine.has(lc(s)));
  const missingSkills = jobSkills.filter((s) => !mine.has(lc(s))).slice(0, 8);

  // 1) Skills overlap — up to 55 points
  let skillPts = 0;
  if (jobSkills.length) {
    const ratio = matchedSkills.length / Math.min(jobSkills.length, 8);
    skillPts = Math.min(55, Math.round(ratio * 55));
  } else if (profile.skills.length) {
    // the posting lists no recognisable skills: fall back to a raw text search
    const hits = profile.skills.filter((s) => lc(text).includes(lc(s))).length;
    skillPts = Math.min(40, hits * 10);
  }
  if (matchedSkills.length) reasons.push(`Matches ${matchedSkills.length} of your skills: ${matchedSkills.slice(0, 5).join(", ")}`);

  // 2) Title / keywords — up to 25 points
  const jobTitle = normTitle(job.title);
  const titleWords = new Set(jobTitle.split(" ").filter((w) => w.length > 2));
  const wanted = [...prefs.keywords, ...profile.headline.split(/[,|/]/)].map((k) => normTitle(k)).filter(Boolean);
  let titlePts = 0;
  for (const k of wanted) {
    if (jobTitle.includes(k)) {
      titlePts = 25;
      reasons.push(`Title matches “${k}”`);
      break;
    }
    const parts = k.split(/\s+/).filter((w) => w.length > 2);
    const overlap = parts.filter((p) => titleWords.has(p)).length;
    if (parts.length && overlap) titlePts = Math.max(titlePts, Math.round((overlap / parts.length) * 18));
  }

  // 3) Location / work mode — up to 12 points
  let locPts = 0;
  const loc = lc(job.location);
  if (prefs.workMode === "remote" && !job.remote) {
    locPts = -15;
    reasons.push("Not remote (you prefer remote)");
  } else if (job.remote) {
    locPts = prefs.workMode === "onsite" ? 2 : 12;
    if (/usa only|us only|united states only|eu only|europe only|uk only|canada only/.test(loc)) {
      locPts -= 10;
      reasons.push(`Restricted location: ${job.location}`);
    } else reasons.push("Remote job");
  } else if (prefs.locations.some((l) => l && loc.includes(lc(l)))) {
    locPts = 12;
    reasons.push(`In your preferred location (${job.location})`);
  }

  // 4) Seniority vs experience — up to 8 points
  let expPts = 4;
  const t = lc(job.title);
  const y = profile.yearsExperience;
  if (/(senior|sr\.|lead|principal|head of|staff|manager|director)/.test(t)) expPts = y >= 5 ? 8 : y >= 3 ? 3 : -8;
  else if (/(junior|jr\.|intern|trainee|entry|graduate|fresher)/.test(t)) expPts = y <= 3 ? 8 : 2;
  const reqYears = job.description.match(/(\d{1,2})\+?\s*(years|yrs)/i);
  if (reqYears && y > 0) {
    const need = parseInt(reqYears[1], 10);
    if (need <= 15) {
      if (y >= need) reasons.push(`You meet the ${need}+ years requirement`);
      else {
        expPts -= Math.min(10, (need - y) * 3);
        reasons.push(`Asks for ${need}+ years (you have ${y})`);
      }
    }
  }

  // 5) Job type preference
  let typePts = 0;
  if (prefs.jobType !== "any" && job.type && !lc(job.type).includes(prefs.jobType.replace("-", ""))&& !lc(job.type).includes(prefs.jobType)) {
    typePts = -8;
    reasons.push(`Job type is ${job.type}`);
  }

  // Salary floor (only when the posting states a salary in the same style, e.g. BD Jobs "Tk. 30000 - 40000")
  let salaryPts = 0;
  // Only compare when the posting is in Taka, the currency the minimum is entered in
  if (prefs.minSalary > 0 && job.salary && /tk|bdt|৳|taka/i.test(job.salary)) {
    const nums = (job.salary.replace(/,/g, "").match(/\d+(\.\d+)?\s*k?/gi) ?? []).map((n) => parseFloat(n) * (/k/i.test(n) ? 1000 : 1));
    const top = Math.max(0, ...nums);
    if (top > 0 && top < prefs.minSalary) {
      salaryPts = -12;
      reasons.push(`Salary (${job.salary}) is below your minimum`);
    }
  }

  // Blocked companies
  if (prefs.blockedCompanies.some((c) => c && lc(job.company).includes(lc(c)))) {
    return { score: 0, matchedSkills, missingSkills, reasons: ["Company is on your blocked list"] };
  }

  const score = Math.max(0, Math.min(100, skillPts + titlePts + locPts + expPts + typePts + salaryPts));
  if (missingSkills.length) reasons.push(`Missing: ${missingSkills.slice(0, 4).join(", ")}`);
  return { score, matchedSkills, missingSkills, reasons };
}

export function scoreColor(score: number): string {
  if (score >= 75) return "var(--good)";
  if (score >= 55) return "var(--warn)";
  return "var(--bad)";
}
