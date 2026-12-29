# ⚡ AutoApply: AI Job Application Assistant

AutoApply finds jobs for you, scores how well each one fits your profile, writes a tailored cover letter, and applies after you approve. It is built for job seekers in Bangladesh (BD Jobs, LinkedIn) and for remote job hunters.

**🌐 Live website: https://junaeid-ali.github.io/auto-job-apply/**

No sign-up, no server. Your data stays in your own browser.

---

## ✨ Features

| | Feature | What it does |
|---|---|---|
| 📄 | **Profile import** | Upload a resume (PDF/DOCX), a LinkedIn profile PDF or a BD Jobs CV. Skills, experience and education are extracted automatically. |
| 🔎 | **Multi-source job search** | Remotive, Arbeitnow, Jobicy, plus BD Jobs and LinkedIn through the Local Helper. |
| 🎯 | **Match score (0–100%)** | Every job is scored on skills, title, location, seniority and salary. Optional AI scoring with Claude. |
| ✅ | **Review queue** | Nothing is sent without your OK. Edit the cover letter, approve or skip. |
| ✍️ | **AI cover letters** | Claude writes a short letter for each job, using only facts from your profile. Templates are used without an API key. |
| 🎚️ | **Preferences & safety** | Keywords, locations, remote/on-site, job type, minimum salary, companies to avoid, minimum score, daily limit. |
| 📋 | **Tracker board** | Drag-and-drop Kanban: Applied → Viewed → Interview → Offer / Rejected, with notes. |
| 🤖 | **AI agent team** | Scout → Matcher → Writer → Applier → Tracker, run on demand or once a day (Autopilot). |
| 💬 | **Career Assistant chatbot** | Chat in English, Bangla or Banglish. It can search jobs, explain matches, prepare applications and change settings using tools. |
| 📊 | **Dashboard** | Applications per week, reply rate, the skills employers want most and the skills to learn next. |
| 🔁 | **Duplicate protection** | The same job posted on two boards is only applied to once. |
| 🔒 | **Encryption & backup** | Optional AES-256 passphrase lock; export/import a backup; delete everything with one click. |
| 🔔 | **Notifications** | Browser notification when new matches are ready. |

## 🧭 How it is built

```
┌───────────────────────────── Your browser ─────────────────────────────┐
│  AutoApply website (React, static on GitHub Pages)                     │
│  • profile, jobs, applications saved in localStorage (optionally       │
│    encrypted)                                                          │
│  • calls job APIs directly (Remotive, Arbeitnow, Jobicy)               │
│  • calls Claude directly with YOUR API key (optional)                  │
└───────────────┬────────────────────────────────────────────────────────┘
                │ http://localhost:4317 (only from the AutoApply site)
┌───────────────▼──────────── Your computer (optional) ──────────────────┐
│  Local Helper (Node.js + Playwright)                                   │
│  • searches BD Jobs and LinkedIn public listings                       │
│  • opens jobs in a real browser where YOU signed in once, fills forms, │
│    attaches your resume and submits                                    │
└────────────────────────────────────────────────────────────────────────┘
```

Why a local helper instead of a server? LinkedIn and BD Jobs have no public API for applying. A server would have to store everyone's passwords. The helper runs on each user's own computer and uses their own signed-in browser session, so no password ever leaves their machine.

## 🚀 Using it

1. Open the **[live website](https://junaeid-ali.github.io/auto-job-apply/)**.
2. **My Profile:** upload your resume, LinkedIn PDF (LinkedIn → More → Save to PDF) or BD Jobs CV.
3. **Preferences:** set job titles, locations, minimum match score and daily limit.
4. **(Optional) Settings:** paste a Claude API key from [console.anthropic.com](https://console.anthropic.com/settings/keys) for AI cover letters, AI scoring and the smart chatbot.
5. **AI Agents → Run full pipeline**, then approve jobs in the **Review Queue**.

### Local Helper (for BD Jobs, LinkedIn and auto-apply)

Needs [Node.js 20+](https://nodejs.org).

```bash
git clone https://github.com/Junaeid-Ali/auto-job-apply.git
cd auto-job-apply/helper
npm install
npx playwright install chromium
npm start
```

On Windows you can just double-click `helper/start-helper.bat`.

Then in the website go to **Settings → Local Helper → Check connection**, and click **Sign in to LinkedIn / BD Jobs** to sign in once in the helper's browser window.

If you host the website somewhere else, allow it with `HELPER_ALLOWED_ORIGINS="https://your-site.example" npm start`.

## 🛠️ Development

```bash
cd web
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in web/dist
```

Every push to `main` deploys the website to GitHub Pages (`.github/workflows/deploy.yml`).

| Path | What |
|---|---|
| `web/src/lib/agents.ts` | The agent team and orchestrator |
| `web/src/lib/assistant.ts` | Chatbot: Claude tool-use agent plus offline command mode |
| `web/src/lib/ai.ts` | Claude API calls (profile extraction, cover letters, AI scoring) |
| `web/src/lib/matcher.ts` | Rule-based match scoring |
| `web/src/lib/resumeParser.ts` | PDF/DOCX text extraction and resume parsing |
| `web/src/lib/jobSources.ts` | Job board APIs |
| `web/src/lib/store.ts`, `crypto.ts` | Local storage and AES-GCM encryption |
| `helper/server.js` | Local Helper HTTP server (localhost only, origin-restricted) |
| `helper/sources.js` | BD Jobs and LinkedIn search |
| `helper/apply.js` | Browser automation that fills in and submits applications |

## ⚠️ Responsible use

- LinkedIn and BD Jobs do not officially allow automation, and heavy use can get an account restricted. Keep the daily limit low (10–20) and review what you send. You use auto-apply at your own risk.
- Always read AI-written cover letters before approving them.
- Jobs from Remotive, Arbeitnow and Jobicy are shown with their source and link back to the original posting, as those boards ask.

## 📄 License

MIT
