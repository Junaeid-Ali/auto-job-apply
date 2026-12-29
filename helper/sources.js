// Job search for sources that the website can't call directly from the browser.
// BD Jobs: the same public JSON endpoints bdjobs.com uses for its own search page.
// LinkedIn: the public "guest" job listings (no login needed).

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function stripHtml(html = "") {
  return String(html)
    .replace(/<\s*(br|\/p|\/li|\/h\d)\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

async function getJson(url, headers = {}) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...headers } });
  if (!res.ok) throw new Error(`${new URL(url).hostname} returned ${res.status}`);
  return res.json();
}

// ---------------- BD Jobs ----------------

const BD_HEADERS = { Origin: "https://bdjobs.com", Referer: "https://bdjobs.com/" };

export async function searchBdjobs(query, _location, limit = 25) {
  const params = new URLSearchParams({
    Icat: "", industry: "", category: "", org: "", jobNature: "", Fcat: "", location: "", Qot: "", jobType: "",
    jobLevel: "", postedWithin: "", deadline: "", keyword: query, pg: "1", qAge: "", Salary: "", experience: "",
    gender: "", MExp: "", genderB: "", MPostings: "", MCat: "", version: "", rpp: String(Math.min(50, limit)),
    Newspaper: "", armyp: "", QDisablePerson: "", pwd: "", workplace: "", facilitiesForPWD: "", SaveFilterList: "",
    UserFilterName: "", HUserFilterName: "", earlyjobaccess: "", isPro: "0", isFresher: "false",
  });
  const data = await getJson(`https://api.bdjobs.com/jobs/api/v1/JobSearch/GetJobSearch?${params}`, BD_HEADERS);
  const rows = [...(data.premiumData ?? []), ...(data.data ?? [])].slice(0, limit);
  const seen = new Set();
  const jobs = [];
  for (const j of rows) {
    if (!j?.Jobid || seen.has(j.Jobid)) continue;
    seen.add(j.Jobid);
    jobs.push({
      id: `bdjobs:${j.Jobid}`,
      source: "bdjobs",
      title: j.jobTitle,
      company: j.companyName,
      location: j.location || "Bangladesh",
      remote: /home|remote|anywhere/i.test(`${j.WorkPlace} ${j.location}`),
      type: String(j.JobType || "").replace(/FullTime/i, "full-time").replace(/PartTime/i, "part-time").toLowerCase(),
      salary: j.Salary && j.Salary !== "--" ? j.Salary : undefined,
      url: `https://bdjobs.com/h/details/${j.Jobid}`,
      description: stripHtml(`${j.jobDescription ?? ""}\nExperience: ${j.experience ?? ""}`),
      tags: [],
      postedAt: j.publishDate,
      foundAt: new Date().toISOString(),
    });
  }
  // Fetch full details (skills, description, salary) for each job, 4 at a time
  for (let i = 0; i < jobs.length; i += 4) {
    await Promise.all(jobs.slice(i, i + 4).map((job) => enrichBdjobs(job).catch(() => {})));
  }
  return jobs;
}

async function enrichBdjobs(job) {
  const id = job.id.split(":")[1];
  const res = await getJson(`https://api.bdjobs.com/jobs/api/v1/JobSubsystem/jobDetails?jobId=${id}&ln=0&IsCorporate=false`, BD_HEADERS);
  const d = Array.isArray(res.data) ? res.data[0] : res.data;
  if (!d) return;
  const skills = String(d.SkillsRequired || "").split(",").map((s) => s.trim()).filter(Boolean);
  job.tags = skills;
  job.description = stripHtml(
    [d.JobDescription, `Education: ${d.EducationRequirements}`, `Experience: ${d.experience}`, `Requirements: ${d.AdditionJobRequirements}`, `Skills: ${skills.join(", ")}`, `Benefits: ${d.OtherBenefits ?? ""}`, d.ApplyEmail ? `How to apply: ${d.ApplyEmail}` : ""].join("\n"),
  ).slice(0, 6000);
  if (d.JobSalaryRangeText) job.salary = d.JobSalaryRangeText;
  if (d.JobWorkPlace && /home|remote/i.test(d.JobWorkPlace)) job.remote = true;
}

// ---------------- LinkedIn (public guest listings) ----------------

function decode(s = "") {
  return stripHtml(s).replace(/\s+/g, " ").trim();
}

export async function searchLinkedin(query, location = "Bangladesh", limit = 25) {
  const jobs = [];
  for (let start = 0; jobs.length < limit && start < 75; start += 25) {
    const url = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${encodeURIComponent(query)}&location=${encodeURIComponent(location || "Bangladesh")}&start=${start}`;
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (res.status === 429) throw new Error("LinkedIn is rate-limiting searches. Try again in a few minutes.");
    if (!res.ok) throw new Error(`LinkedIn returned ${res.status}`);
    const html = await res.text();
    const cards = html.split(/<li>/).slice(1);
    if (!cards.length) break;
    for (const c of cards) {
      const id = c.match(/jobPosting:(\d+)/)?.[1];
      const title = decode(c.match(/base-search-card__title[^>]*>([\s\S]*?)<\/h3>/)?.[1]);
      const company = decode(c.match(/base-search-card__subtitle[^>]*>([\s\S]*?)<\/h4>/)?.[1]);
      const loc = decode(c.match(/job-search-card__location[^>]*>([\s\S]*?)<\/span>/)?.[1]);
      const posted = c.match(/datetime="([^"]+)"/)?.[1];
      if (!id || !title) continue;
      jobs.push({
        id: `linkedin:${id}`,
        source: "linkedin",
        title,
        company,
        location: loc || location,
        remote: /remote/i.test(loc + " " + title),
        type: "",
        url: `https://www.linkedin.com/jobs/view/${id}/`,
        description: "",
        tags: [],
        postedAt: posted,
        foundAt: new Date().toISOString(),
      });
      if (jobs.length >= limit) break;
    }
    await sleep(800);
  }
  // Fetch descriptions for the first 10, slowly, to stay polite
  for (const job of jobs.slice(0, 10)) {
    try {
      const id = job.id.split(":")[1];
      const res = await fetch(`https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${id}`, { headers: { "User-Agent": UA } });
      if (res.ok) {
        const html = await res.text();
        const desc = html.match(/show-more-less-html__markup[^>]*>([\s\S]*?)<\/div>/)?.[1];
        if (desc) job.description = stripHtml(desc).slice(0, 6000);
        const crit = [...html.matchAll(/description__job-criteria-text[^>]*>([\s\S]*?)<\/span>/g)].map((m) => decode(m[1]));
        if (crit[1]) job.type = crit[1].toLowerCase();
      }
    } catch {
      /* description is optional */
    }
    await sleep(500);
  }
  return jobs;
}
