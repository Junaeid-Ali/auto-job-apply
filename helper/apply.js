// Fills in (and optionally submits) job applications in a real, visible browser window.
// The browser uses a profile folder on this computer, so after the user signs in once to
// LinkedIn / BD Jobs the session is remembered. Passwords are never handled by this code.
import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PROFILE_DIR = process.env.HELPER_PROFILE_DIR || path.join(here, ".browser-profile");

let ctxPromise = null;

export async function getContext() {
  if (!ctxPromise) {
    ctxPromise = chromium
      .launchPersistentContext(PROFILE_DIR, { headless: process.env.HELPER_HEADLESS === "1", viewport: null, args: ["--start-maximized"] })
      .then((ctx) => {
        ctx.on("close", () => (ctxPromise = null));
        return ctx;
      })
      .catch((e) => {
        ctxPromise = null;
        throw e;
      });
  }
  return ctxPromise;
}

export function contextOpen() {
  return ctxPromise !== null;
}

export async function sessionStatus() {
  if (!ctxPromise) return { linkedin: false, bdjobs: false };
  try {
    const cookies = await (await getContext()).cookies();
    return {
      linkedin: cookies.some((c) => c.name === "li_at" && c.domain.includes("linkedin.com")),
      bdjobs: cookies.some((c) => c.domain.includes("bdjobs.com") && /user|auth|login|session|token/i.test(c.name) && c.value.length > 8),
    };
  } catch {
    return { linkedin: false, bdjobs: false };
  }
}

const LOGIN_URLS = {
  linkedin: "https://www.linkedin.com/login",
  bdjobs: "https://mybdjobs.bdjobs.com/mybdjobs/signin.asp",
};

export async function openLogin(site) {
  const ctx = await getContext();
  const page = await ctx.newPage();
  await page.goto(LOGIN_URLS[site], { waitUntil: "domcontentloaded" });
  await page.bringToFront();
  return `A browser window opened at the ${site === "bdjobs" ? "BD Jobs" : "LinkedIn"} sign-in page. Sign in there, then come back. You only need to do this once.`;
}

// ---------------- form filling ----------------

function resumeFile(profile) {
  if (!profile.resumeDataUrl) return null;
  const m = profile.resumeDataUrl.match(/^data:[^;]*;base64,(.*)$/);
  if (!m) return null;
  const safeName = (profile.resumeFileName || "resume.pdf").replace(/[^\w.\- ]/g, "_");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "autoapply-"));
  const file = path.join(dir, safeName);
  fs.writeFileSync(file, Buffer.from(m[1], "base64"));
  return file;
}

function valueFor(desc, kind, data) {
  const d = desc.toLowerCase();
  const [first, ...rest] = (data.profile.name || "").split(/\s+/);
  const rules = [
    [/first.?name|given.?name/, first],
    [/last.?name|surname|family.?name/, rest.join(" ")],
    [/full.?name|^name$|your name|candidate name|\bname\b/, data.profile.name],
    [/e-?mail/, data.profile.email],
    [/phone|mobile|contact.?(no|number)|cell/, data.profile.phone],
    [/linkedin/, data.profile.linkedin],
    [/portfolio|website|github|personal.?(site|url)/, data.profile.portfolio],
    [/years?.{0,20}experience|experience.{0,20}years?|total experience/, String(data.profile.yearsExperience || "")],
    [/expected.?salary|salary|ctc|compensation/, data.expectedSalary ? String(data.expectedSalary) : ""],
    [/city|location|address/, data.profile.location],
    [/headline|current.?(title|position|designation)/, data.profile.headline],
    [/cover.?letter|motivation|why.{0,30}(you|us|join|interested)|message to|additional information|tell us about yourself/, data.coverLetter],
  ];
  for (const [re, v] of rules) if (re.test(d) && v) return v;
  if (kind === "textarea" && /cover|letter|message|comment|note|summary/.test(d)) return data.coverLetter;
  return null;
}

/** Fill every visible, empty field we can recognise inside `scope`. Returns counts. */
async function fillForm(scope, data, steps) {
  let filled = 0;
  let unknownRequired = 0;
  const fields = scope.locator("input:visible, textarea:visible");
  const n = await fields.count();
  for (let i = 0; i < n; i++) {
    const el = fields.nth(i);
    try {
      const info = await el.evaluate((node) => {
        const e = node;
        const type = (e.getAttribute("type") || e.tagName).toLowerCase();
        const id = e.id;
        let label = "";
        if (id) label = document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent || "";
        if (!label) label = e.closest("label")?.textContent || "";
        if (!label) {
          const by = e.getAttribute("aria-labelledby");
          if (by) label = by.split(" ").map((x) => document.getElementById(x)?.textContent || "").join(" ");
        }
        const desc = [label, e.getAttribute("aria-label"), e.getAttribute("placeholder"), e.getAttribute("name"), id].filter(Boolean).join(" ");
        return { type, desc: desc.replace(/\s+/g, " ").trim(), value: e.value, required: e.required || e.getAttribute("aria-required") === "true", tag: e.tagName.toLowerCase() };
      });
      if (["hidden", "submit", "button", "checkbox", "radio", "file", "search", "password"].includes(info.type)) continue;
      if (info.value && info.value.trim()) continue;
      const v = valueFor(info.desc, info.tag, data);
      if (v) {
        await el.fill(String(v));
        filled++;
      } else if (info.required) {
        unknownRequired++;
        steps.push(`Needs your answer: “${info.desc.slice(0, 80)}”`);
      }
    } catch {
      /* field disappeared or is not editable */
    }
  }
  // Resume upload
  if (data.resumePath) {
    const files = scope.locator('input[type="file"]');
    const count = await files.count();
    for (let i = 0; i < count; i++) {
      try {
        const accept = (await files.nth(i).getAttribute("accept")) || "";
        if (accept && !/pdf|doc|\*|application/i.test(accept)) continue;
        await files.nth(i).setInputFiles(data.resumePath);
        steps.push("Attached your resume");
        break;
      } catch {
        /* not a resume input */
      }
    }
  }
  return { filled, unknownRequired };
}

const SUCCESS = /application (was |has been )?(sent|submitted|received)|successfully (applied|submitted)|applied successfully|thank(s| you) for (applying|your application)|your application (is|was) (on its way|sent)|already applied/i;

async function pageText(page) {
  try {
    return await page.locator("body").innerText({ timeout: 3000 });
  } catch {
    return "";
  }
}

async function clickIfVisible(locator, timeout = 2500) {
  try {
    const first = locator.first();
    await first.waitFor({ state: "visible", timeout });
    await first.click();
    return true;
  } catch {
    return false;
  }
}

// ---------------- site flows ----------------

async function linkedinFlow(page, data, steps) {
  const signedIn = (await sessionStatus()).linkedin;
  if (/\/(login|checkpoint|authwall)/.test(page.url()) || !signedIn) {
    return { status: "needs_user", message: "Please sign in to LinkedIn first (Settings → Sign in to LinkedIn)." };
  }
  const easy = page.getByRole("button", { name: /easy apply/i });
  if (!(await clickIfVisible(easy, 6000))) {
    steps.push("No Easy Apply on this job: trying the company's own application page");
    const [popup] = await Promise.all([
      page.context().waitForEvent("page", { timeout: 8000 }).catch(() => null),
      clickIfVisible(page.getByRole("button", { name: /^apply/i }).or(page.getByRole("link", { name: /^apply/i }))),
    ]);
    const target = popup ?? page;
    await target.waitForLoadState("domcontentloaded").catch(() => {});
    return genericFlow(target, data, steps, false);
  }
  steps.push("Opened LinkedIn Easy Apply");
  const modal = page.locator(".jobs-easy-apply-modal, [role='dialog']").first();
  for (let step = 0; step < 12; step++) {
    await page.waitForTimeout(1200);
    const { unknownRequired } = await fillForm(modal, data, steps);
    const submit = modal.getByRole("button", { name: /submit application/i });
    if (await submit.isVisible().catch(() => false)) {
      if (!data.autoSubmit) return { status: "filled", message: "Everything is filled in. Review it and click “Submit application” in the browser window." };
      // un-tick "follow company" is left as the user's LinkedIn default
      await submit.click();
      await page.waitForTimeout(2500);
      steps.push("Clicked “Submit application”");
      return SUCCESS.test(await pageText(page))
        ? { status: "submitted", message: "Application submitted on LinkedIn." }
        : { status: "filled", message: "Clicked submit. Please confirm in the browser window that it went through." };
    }
    const next = modal.getByRole("button", { name: /^(review|next|continue)/i });
    if (!(await clickIfVisible(next, 3000))) break;
    await page.waitForTimeout(800);
    const errors = await modal.locator(".artdeco-inline-feedback--error:visible").count().catch(() => 0);
    if (errors > 0 || unknownRequired > 0) {
      return { status: "needs_user", message: "LinkedIn asks some questions only you can answer. Please finish them in the browser window." };
    }
  }
  return { status: "needs_user", message: "Could not finish the Easy Apply steps automatically. Please finish in the browser window." };
}

async function bdjobsFlow(page, data, steps) {
  const apply = page.getByRole("button", { name: /apply now|apply online/i }).or(page.getByRole("link", { name: /apply now|apply online/i }));
  if (!(await clickIfVisible(apply, 8000))) {
    const text = await pageText(page);
    if (/send your cv|email your cv|e-mail/i.test(text)) {
      return { status: "needs_user", message: "This BD Jobs employer only accepts CVs by email. See “How to apply” in the job post." };
    }
    return { status: "needs_user", message: "Could not find the BD Jobs “Apply Now” button on this page." };
  }
  steps.push("Clicked BD Jobs “Apply Now”");
  await page.waitForTimeout(2500);
  if (/signin|login/i.test(page.url())) {
    return { status: "needs_user", message: "Please sign in to BD Jobs first (Settings → Sign in to BD Jobs), then try again." };
  }
  const dialog = page.locator("[role='dialog'], .modal.show, .modal-content").first();
  const scope = (await dialog.isVisible().catch(() => false)) ? dialog : page.locator("body");
  await fillForm(scope, data, steps);
  if (!data.autoSubmit) return { status: "filled", message: "Expected salary is filled in. Click the final Apply/Submit button in the browser window." };
  const confirm = scope.getByRole("button", { name: /^(apply|submit|confirm|yes)/i });
  if (await clickIfVisible(confirm, 4000)) {
    steps.push("Confirmed the BD Jobs application");
    await page.waitForTimeout(2500);
  }
  const text = await pageText(page);
  return SUCCESS.test(text)
    ? { status: "submitted", message: "Applied on BD Jobs." }
    : { status: "filled", message: "Submitted the BD Jobs form. Please check the browser window to make sure it went through." };
}

async function genericFlow(page, data, steps, clickApply = true) {
  if (clickApply) {
    const btn = page.getByRole("button", { name: /^apply|apply (now|for this job|online)/i }).or(page.getByRole("link", { name: /^apply|apply (now|for this job|online)/i }));
    const [popup] = await Promise.all([page.context().waitForEvent("page", { timeout: 5000 }).catch(() => null), clickIfVisible(btn, 5000)]);
    if (popup) {
      page = popup;
      await page.waitForLoadState("domcontentloaded").catch(() => {});
    }
    await page.waitForTimeout(2000);
  }
  if (/captcha|are you a robot|verify you are human/i.test(await pageText(page))) {
    return { status: "needs_user", message: "The site shows a CAPTCHA. Please complete it in the browser window." };
  }
  const { filled, unknownRequired } = await fillForm(page.locator("body"), data, steps);
  steps.push(`Filled ${filled} field(s) on ${new URL(page.url()).hostname}`);
  if (filled === 0) return { status: "needs_user", message: "Opened the application page, but found no form to fill. It may need an account on that site." };
  if (unknownRequired > 0 || !data.autoSubmit) {
    return { status: unknownRequired ? "needs_user" : "filled", message: unknownRequired ? "Some required questions need your answers. Finish them in the browser window." : "Form filled. Review it and press Submit in the browser window." };
  }
  const submit = page.getByRole("button", { name: /submit|send application|^apply$/i });
  if (!(await clickIfVisible(submit, 3000))) return { status: "filled", message: "Form filled, but no Submit button was found. Please submit in the browser window." };
  await page.waitForTimeout(3000);
  steps.push("Clicked Submit");
  return SUCCESS.test(await pageText(page))
    ? { status: "submitted", message: "Application submitted." }
    : { status: "filled", message: "Clicked Submit. Please check the browser window to confirm." };
}

export async function applyToJob(body) {
  const steps = [];
  const { job, profile, coverLetter, autoSubmit } = body;
  if (!job?.url || !/^https?:\/\//.test(job.url)) throw new Error("Missing job URL");
  const data = { profile, coverLetter: coverLetter || "", autoSubmit: !!autoSubmit, resumePath: resumeFile(profile), expectedSalary: body.expectedSalary };
  const ctx = await getContext();
  const page = await ctx.newPage();
  await page.bringToFront();
  steps.push(`Opened ${job.url}`);
  await page.goto(job.url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(2000);
  let result;
  try {
    const host = new URL(page.url()).hostname;
    if (host.includes("linkedin.com")) result = await linkedinFlow(page, data, steps);
    else if (host.includes("bdjobs.com")) result = await bdjobsFlow(page, data, steps);
    else result = await genericFlow(page, data, steps);
  } catch (e) {
    result = { status: "failed", message: e.message };
  } finally {
    if (data.resumePath) setTimeout(() => fs.rmSync(path.dirname(data.resumePath), { recursive: true, force: true }), 60000);
  }
  // Leave the tab open when the user still has to act; close it when everything is done.
  if (result.status === "submitted") setTimeout(() => page.close().catch(() => {}), 4000);
  return { ...result, steps };
}
