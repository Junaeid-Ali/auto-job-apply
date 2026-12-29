import type { Education, Experience, Profile, ProfileSource } from "./types";
import { extractSkills } from "./skills";

// ---------- text extraction ----------

export async function extractText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf") || file.type === "application/pdf") return extractPdf(file);
  if (name.endsWith(".docx")) return extractDocx(file);
  if (name.endsWith(".txt") || name.endsWith(".md") || file.type.startsWith("text/")) return file.text();
  throw new Error("Unsupported file. Please upload a PDF, DOCX or TXT file.");
}

async function extractPdf(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    // Rebuild lines using the y coordinate of each text item
    let lastY: number | null = null;
    let line = "";
    const lines: string[] = [];
    for (const item of content.items as Array<{ str: string; transform: number[]; hasEOL?: boolean }>) {
      if (!("str" in item)) continue;
      const y = Math.round(item.transform[5]);
      if (lastY !== null && Math.abs(y - lastY) > 2) {
        lines.push(line.trim());
        line = "";
      }
      line += (line && !line.endsWith(" ") ? " " : "") + item.str;
      lastY = y;
      if (item.hasEOL) {
        lines.push(line.trim());
        line = "";
        lastY = null;
      }
    }
    if (line.trim()) lines.push(line.trim());
    pages.push(lines.filter(Boolean).join("\n"));
  }
  return pages.join("\n");
}

async function extractDocx(file: File): Promise<string> {
  const mammoth = await import("mammoth");
  const res = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return res.value;
}

export function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

// ---------- heuristic parsing (works without AI) ----------

const SECTION_ALIASES: Record<string, string[]> = {
  summary: ["summary", "about", "about me", "profile", "career objective", "objective", "professional summary", "career summary"],
  skills: ["skills", "top skills", "technical skills", "key skills", "core competencies", "specialization", "skills & expertise"],
  experience: ["experience", "work experience", "employment history", "professional experience", "employment", "work history"],
  education: ["education", "academic qualification", "academic qualifications", "educational qualification", "academics"],
  contact: ["contact", "contact information", "personal details", "personal information"],
  other: ["certifications", "languages", "projects", "training summary", "honors-awards", "publications", "references", "reference", "interests", "career and application information", "language proficiency"],
};

function sectionOf(line: string): string | null {
  const l = line.toLowerCase().replace(/[:\-–_]+$/, "").trim();
  if (l.length > 40) return null;
  for (const [key, list] of Object.entries(SECTION_ALIASES)) if (list.includes(l)) return key;
  return null;
}

function splitSections(text: string): Record<string, string[]> {
  const out: Record<string, string[]> = { header: [] };
  let cur = "header";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const s = sectionOf(line);
    if (s) {
      cur = s;
      out[cur] ??= [];
      continue;
    }
    (out[cur] ??= []).push(line);
  }
  return out;
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE = /(\+?88)?[\s-]?0?1[3-9]\d{2}[\s-]?\d{3}[\s-]?\d{3}|\+?\d[\d\s().-]{8,}\d/;
const LINKEDIN = /(https?:\/\/)?(www\.)?linkedin\.com\/in\/[A-Za-z0-9_\-%]+/i;
const GITHUB = /(https?:\/\/)?(www\.)?github\.com\/[A-Za-z0-9_-]+/i;
const YEAR_RANGE = /((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+)?(19|20)\d{2}\s*[-–to]+\s*(((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+)?(19|20)\d{2}|present|current|continuing|now)/i;

function guessName(header: string[], all: string[]): string {
  const candidates = [...header.slice(0, 6), ...all.slice(0, 6)];
  for (const l of candidates) {
    if (EMAIL.test(l) || PHONE.test(l) || /\d/.test(l) || l.length > 40) continue;
    if (/resume|curriculum|vitae|\bcv\b|page \d/i.test(l)) continue;
    const words = l.split(/\s+/);
    if (words.length >= 2 && words.length <= 5 && words.every((w) => /^[A-Za-z.'-]+$/.test(w))) return l;
  }
  return "";
}

function estimateYears(text: string, fullText = text): number {
  const explicit = fullText.match(/(\d{1,2})\+?\s*(years?|yrs?)\s+(of\s+)?(professional\s+|work\s+|industry\s+|hands-on\s+)?experience/i);
  if (explicit) return Math.min(40, parseInt(explicit[1], 10));

  // Sum year ranges in the experience section
  let months = 0;
  const now = new Date().getFullYear();
  for (const m of text.matchAll(new RegExp(YEAR_RANGE, "gi"))) {
    const years = m[0].match(/(19|20)\d{2}/g)?.map(Number) ?? [];
    const end = /present|current|continuing|now/i.test(m[0]) ? now : years[1] ?? years[0];
    if (years[0] && end >= years[0]) months += (end - years[0]) * 12 || 6;
  }
  return Math.min(40, Math.round(months / 12));
}

const TITLE_WORDS = /(developer|engineer|manager|officer|executive|intern|designer|analyst|lead|assistant|consultant|specialist|accountant|teacher|lecturer|coordinator|administrator|architect|programmer|representative|supervisor|director|head|associate|trainee|technician|scientist|writer|marketer|agent)/i;
const COMPANY_WORDS = /(ltd|limited|inc\b|corp|company|bank|group|university|college|school|solutions|technologies|technology|tech\b|software|systems|ltd\.|plc|llc|gmbh|foundation|ngo|organization|organisation|agency|studio|labs?\b|bd\b|bangladesh)/i;

function parseExperience(lines: string[]): Experience[] {
  const items: Experience[] = [];
  let cur: Experience = { title: "", company: "", period: "", summary: "" };
  const flush = () => {
    if (cur.title || cur.company) items.push(cur);
    cur = { title: "", company: "", period: "", summary: "" };
  };
  for (const line of lines) {
    const period = line.match(YEAR_RANGE)?.[0];
    if (period) {
      if (cur.period) flush();
      cur.period = period;
      continue;
    }
    const short = line.length < 70;
    const looksTitle = TITLE_WORDS.test(line) && !COMPANY_WORDS.test(line);
    const looksCompany = COMPANY_WORDS.test(line) && !TITLE_WORDS.test(line);
    if (short && (cur.summary || (cur.title && cur.company)) && (looksTitle || looksCompany)) flush();
    if (short && !cur.title && (looksTitle || (!looksCompany && !cur.company && !cur.title))) cur.title = line;
    else if (short && !cur.company && !looksTitle) cur.company = line;
    else cur.summary += (cur.summary ? " " : "") + line;
  }
  flush();
  return items.slice(0, 8);
}

function parseEducation(lines: string[]): Education[] {
  const out: Education[] = [];
  for (let i = 0; i < lines.length && out.length < 5; i++) {
    const l = lines[i];
    if (/(bsc|b\.sc|msc|m\.sc|bba|mba|b\.?a\b|m\.?a\b|hsc|ssc|bachelor|master|diploma|phd|degree|engineering|honours|honors|a level|o level)/i.test(l)) {
      const year = (l.match(/(19|20)\d{2}/g) ?? lines[i + 1]?.match(/(19|20)\d{2}/g) ?? []).pop() ?? "";
      const inst = /university|college|institute|school|academy/i.test(l) ? l : (lines[i + 1] ?? lines[i - 1] ?? "");
      out.push({ degree: l.replace(/\(.*?\)/g, "").trim(), institution: inst, year });
    }
  }
  return out;
}

export function parseResumeText(text: string, source: ProfileSource): Partial<Profile> {
  const sections = splitSections(text);
  const all = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const header = sections.header ?? [];
  const contactText = [...header, ...(sections.contact ?? [])].join("\n") + "\n" + text.slice(0, 1500);

  const email = text.match(EMAIL)?.[0] ?? "";
  const phone = contactText.match(PHONE)?.[0]?.trim() ?? "";
  const linkedin = text.match(LINKEDIN)?.[0];
  const github = text.match(GITHUB)?.[0];

  const skillsSection = (sections.skills ?? []).join(", ");
  const skills = Array.from(new Set([...extractSkills(skillsSection), ...extractSkills(text)]));

  const name = guessName(header, all);
  // Headline: in LinkedIn exports the line right after the name; otherwise first short non-contact line
  let headline = "";
  const nameIdx = all.indexOf(name);
  if (nameIdx >= 0) {
    const next = all.slice(nameIdx + 1, nameIdx + 4).find((l) => !EMAIL.test(l) && !PHONE.test(l) && l.length < 120);
    headline = next ?? "";
  }

  const CITY = /dhaka|chittagong|chattogram|sylhet|khulna|rajshahi|barishal|rangpur|mymensingh|gazipur|narayanganj|comilla|cumilla|bangladesh/i;
  const locationLine = all
    .slice(0, 25)
    .flatMap((l) => l.split(/\s*[|•·]\s*/))
    .map((part) => part.replace(EMAIL, "").replace(PHONE, "").replace(/^(address|location)\s*:\s*/i, "").trim())
    .find((part) => CITY.test(part) && part.length < 80);

  return {
    name,
    email,
    phone,
    headline,
    location: locationLine ?? "",
    summary: (sections.summary ?? []).join(" ").slice(0, 1200),
    skills,
    yearsExperience: estimateYears((sections.experience ?? []).join("\n") || text, text),
    experience: parseExperience(sections.experience ?? []),
    education: parseEducation(sections.education ?? []),
    links: { ...(linkedin ? { linkedin: linkedin.startsWith("http") ? linkedin : "https://" + linkedin } : {}), ...(github ? { github: github.startsWith("http") ? github : "https://" + github } : {}) },
    sources: [source],
  };
}

/**
 * Merge freshly imported data into the profile. The new file wins for every field it
 * actually contains (so uploading an updated CV updates the profile); fields it lacks keep
 * what was there. Skills from all imported sources are combined.
 */
export function mergeProfile(cur: Profile, incoming: Partial<Profile>): Profile {
  const str = (a: string, b?: string) => (b && b.trim() ? b.trim() : a);
  return {
    ...cur,
    name: str(cur.name, incoming.name),
    email: str(cur.email, incoming.email),
    phone: str(cur.phone, incoming.phone),
    location: str(cur.location, incoming.location),
    headline: str(cur.headline, incoming.headline),
    summary: str(cur.summary, incoming.summary),
    skills: Array.from(new Set([...(incoming.skills ?? []), ...cur.skills])),
    yearsExperience: incoming.yearsExperience ? incoming.yearsExperience : cur.yearsExperience,
    experience: incoming.experience?.length ? incoming.experience : cur.experience,
    education: incoming.education?.length ? incoming.education : cur.education,
    links: { ...cur.links, ...Object.fromEntries(Object.entries(incoming.links ?? {}).filter(([, v]) => v)) },
    sources: Array.from(new Set([...cur.sources, ...(incoming.sources ?? [])])),
    updatedAt: new Date().toISOString(),
  };
}
