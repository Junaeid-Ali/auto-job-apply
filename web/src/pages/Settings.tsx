import { useEffect, useRef, useState } from "react";
import { disableEncryption, enableEncryption, exportBackup, importBackup, isEncrypted, lockNow, setState, useStore, wipeAll } from "../lib/store";
import { isRunning, matchAll, runPipeline, scout, tracker } from "../lib/agents";
import { MODELS, client, friendlyError, model } from "../lib/ai";
import { helperHealth, helperLogin, type HelperHealth } from "../lib/helper";
import { requestNotifications } from "../lib/notify";
import { SOURCE_INFO } from "../lib/jobSources";
import { useTab } from "../lib/nav";
import { ChipInput, timeAgo } from "../components/ui";
import { Icon } from "../components/icons";
import { toast } from "../components/Toast";
import { TEAM, TeamProgress } from "../components/Team";
import type { AgentName, JobSourceId, Preferences, Settings } from "../lib/types";

const REPO = "https://github.com/Junaeid-Ali/auto-job-apply";
const TABS = ["automation", "ai", "helper", "privacy", "help"] as const;
type Tab = (typeof TABS)[number];

const setSettings = (patch: Partial<Settings>) => setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));

function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="check" style={{ alignItems: "flex-start" }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ marginTop: 4 }} />
      <span>{label}{hint && <span className="hint" style={{ display: "block" }}>{hint}</span>}</span>
    </label>
  );
}

// ---------- Automation ----------
function Automation() {
  const p = useStore((s) => s.preferences);
  const settings = useStore((s) => s.settings);
  const logs = useStore((s) => s.logs);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<AgentName | "all">("all");

  const updatePrefs = (patch: Partial<Preferences>, rescore = false) => {
    setState((s) => ({ ...s, preferences: { ...s.preferences, ...patch } }));
    if (rescore) matchAll();
  };
  const run = async (fn: () => Promise<unknown> | unknown, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast(done);
    } finally {
      setBusy(false);
    }
  };
  const toggleSource = (id: JobSourceId) => {
    const next = p.sources.includes(id) ? p.sources.filter((x) => x !== id) : [...p.sources, id];
    if (!next.length) return toast("Keep at least one job site on.", { kind: "bad" });
    updatePrefs({ sources: next });
  };
  const shown = logs.filter((l) => filter === "all" || l.agent === filter);

  return (
    <div className="stack">
      <div className="card">
        <div className="row between">
          <div>
            <h2>Your AI job team</h2>
            <p className="small muted" style={{ margin: 0 }}>Five helpers that work in order each time you click “Find new jobs”.</p>
          </div>
          <button className="btn primary" disabled={busy || isRunning()} onClick={() => void run(() => runPipeline("manual"), "The team finished. See the activity below.")}>
            <Icon name="play" size={16} />{busy ? "Working…" : "Run all now"}
          </button>
        </div>
        {busy ? <TeamProgress running /> : (
          <div className="grid cols-3" style={{ marginTop: 14, gap: 10 }}>
            {TEAM.map((t, i) => (
              <div key={t.name} className="row nowrap" style={{ alignItems: "flex-start" }}>
                <div className="big-action"><div className="ico" style={{ width: 34, height: 34, borderRadius: 10 }}><Icon name={t.icon} size={17} /></div></div>
                <div><strong className="small">{i + 1}. {t.name}</strong><div className="tiny muted">{t.does}</div></div>
              </div>
            ))}
          </div>
        )}
        <details className="more" style={{ marginTop: 14 }}>
          <summary>Run just one step <Icon name="chevronDown" size={16} /></summary>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn sm" disabled={busy} onClick={() => void run(async () => matchAll(await scout()), "Search finished.")}>Search &amp; score jobs</button>
            <button className="btn sm" disabled={busy} onClick={() => void run(() => matchAll(), "All jobs re-scored.")}>Re-score all jobs</button>
            <button className="btn sm" disabled={busy} onClick={() => void run(tracker, "Follow-ups checked.")}>Check follow-ups</button>
          </div>
        </details>
      </div>

      <div className="grid cols-2">
        <div className="card stack">
          <h2>Run automatically</h2>
          <Switch checked={p.autopilot} onChange={(autopilot) => updatePrefs({ autopilot })} label="Find new jobs once a day" hint={`Works while this site is open in a tab. Last run: ${settings.lastAutopilotRun ? timeAgo(settings.lastAutopilotRun) : "never"}.`} />
          <Switch
            checked={settings.notifications}
            onChange={async (on) => {
              if (on && !(await requestNotifications())) return toast("Your browser blocked notifications. Allow them in the site settings.", { kind: "bad" });
              setSettings({ notifications: on });
            }}
            label="Notify me when new matches are ready"
          />
        </div>

        <div className="card stack">
          <h2>Quality &amp; safety</h2>
          <label className="field">Only prepare jobs that match at least {p.minMatchScore}%
            <input type="range" min={20} max={95} step={5} value={p.minMatchScore} onChange={(e) => updatePrefs({ minMatchScore: Number(e.target.value) })} />
          </label>
          <label className="field">Send at most {p.dailyApplyLimit} applications a day <span className="hint">A low number keeps your accounts safe.</span>
            <input type="range" min={1} max={50} value={p.dailyApplyLimit} onChange={(e) => updatePrefs({ dailyApplyLimit: Number(e.target.value) })} />
          </label>
          <label className="field">Skip my review for matches above: {p.autoApproveAbove ? `${p.autoApproveAbove}%` : "never (recommended)"}
            <input type="range" min={65} max={100} step={5} value={p.autoApproveAbove || 65} onChange={(e) => updatePrefs({ autoApproveAbove: Number(e.target.value) < 70 ? 0 : Number(e.target.value) })} />
          </label>
        </div>

        <div className="card stack">
          <h2>Job sites to search</h2>
          <div className="chips">
            {(Object.keys(SOURCE_INFO) as JobSourceId[]).map((id) => {
              const on = p.sources.includes(id);
              return (
                <button key={id} type="button" className={`toggle-chip ${on ? "on" : ""}`} aria-pressed={on} onClick={() => toggleSource(id)}>
                  {on && <Icon name="check" size={14} />}{SOURCE_INFO[id].label}
                </button>
              );
            })}
          </div>
          <p className="tiny muted" style={{ margin: 0 }}>BD Jobs and LinkedIn need the <a href="#/settings?tab=helper">Desktop Helper</a>.</p>
        </div>

        <div className="card stack">
          <h2>Companies to skip</h2>
          <ChipInput value={p.blockedCompanies} onChange={(blockedCompanies) => updatePrefs({ blockedCompanies }, true)} placeholder="Company name, then Enter" />
        </div>
      </div>

      <div className="card">
        <div className="row between">
          <h2>Activity</h2>
          <div className="row">
            <select style={{ width: "auto" }} value={filter} onChange={(e) => setFilter(e.target.value as AgentName | "all")} aria-label="Filter activity">
              <option value="all">Everything</option>
              {["Scout", "Matcher", "Writer", "Applier", "Tracker", "Assistant", "System"].map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            {logs.length > 0 && <button className="btn sm ghost" onClick={() => setState((s) => ({ ...s, logs: [] }))}>Clear</button>}
          </div>
        </div>
        {shown.length === 0 ? <p className="muted small">Nothing yet.</p> : (
          <div className="log">
            {shown.slice(0, 200).map((l) => (
              <div key={l.id} className={`l ${l.level}`}>
                <span className="muted">{timeAgo(l.at)}</span>
                <span className="a">{l.agent}</span>
                <span className="m">{l.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- AI ----------
function AiTab() {
  const settings = useStore((s) => s.settings);
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  const test = async () => {
    setTesting(true);
    setMsg(null);
    try {
      const m = await client().models.retrieve(model());
      setMsg({ ok: true, text: `It works. Using ${m.display_name}.` });
    } catch (e) {
      setMsg({ ok: false, text: friendlyError(e) });
    }
    setTesting(false);
  };

  return (
    <div className="card stack" style={{ maxWidth: 680 }}>
      <h2>Claude AI <span className="hint" style={{ fontWeight: 400 }}>optional</span></h2>
      <p className="small muted" style={{ margin: 0 }}>
        AutoApply works without this. With your own Claude API key you get better CV reading, personal cover letters, smarter match scores and a much more capable Assistant. You pay Anthropic directly for what you use (usually a few cents a day).
      </p>
      <ol className="steps-list small" style={{ marginTop: 6 }}>
        <li>Get a key at <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener noreferrer">console.anthropic.com</a></li>
        <li>Paste it below and click <strong>Test</strong></li>
      </ol>
      <label className="field">API key
        <div className="row nowrap">
          <input type={show ? "text" : "password"} value={settings.anthropicApiKey} placeholder="sk-ant-…" autoComplete="off" spellCheck={false} onChange={(e) => { setSettings({ anthropicApiKey: e.target.value.trim() }); setMsg(null); }} />
          <button className="btn" onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
        </div>
      </label>
      <div className="row">
        <button className="btn primary" disabled={!settings.anthropicApiKey || testing} onClick={() => void test()}>{testing ? "Testing…" : "Test"}</button>
        {settings.anthropicApiKey && <button className="btn ghost" onClick={() => { setSettings({ anthropicApiKey: "" }); setMsg(null); toast("Key removed.", { kind: "info" }); }}>Remove key</button>}
      </div>
      {msg && <div className={`inline-msg ${msg.ok ? "" : "bad"}`} style={{ marginTop: 0 }}>{msg.ok && <Icon name="check" size={15} style={{ verticalAlign: -3, marginRight: 6 }} />}{msg.text}</div>}
      <details className="more">
        <summary>Model <Icon name="chevronDown" size={16} /></summary>
        <select style={{ marginTop: 10 }} value={settings.model} onChange={(e) => setSettings({ model: e.target.value })} aria-label="Model">
          {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </details>
      <p className="tiny muted" style={{ margin: 0 }}>Your key goes only from this browser to Anthropic. On a shared computer, turn on the passphrase lock in Privacy &amp; data.</p>
    </div>
  );
}

// ---------- Desktop Helper ----------
function HelperTab() {
  const settings = useStore((s) => s.settings);
  const [h, setH] = useState<HelperHealth | null | undefined>(undefined);
  const check = async () => {
    setH(undefined);
    setH(await helperHealth());
  };
  useEffect(() => {
    void check();
  }, [settings.helperUrl]);

  const login = async (site: "linkedin" | "bdjobs") => {
    try {
      const r = await helperLogin(site);
      toast(r.message, { kind: "info", ms: 7000 });
    } catch (e) {
      toast(friendlyError(e), { kind: "bad" });
    }
  };

  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <div className="card stack">
        <div className="row between">
          <h2 style={{ margin: 0 }}>Desktop Helper</h2>
          {h === undefined ? <span className="pill">Checking…</span> : h ? <span className="pill good"><Icon name="check" size={12} />Connected</span> : <span className="pill">Not running</span>}
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          A small free program for your Windows, Mac or Linux computer. It adds <strong>BD Jobs</strong> and <strong>LinkedIn</strong> search, and fills in and sends applications for you in a real browser window. Optional: without it you apply yourself with one click.
        </p>

        {h ? (
          <>
            <h3 style={{ marginTop: 6 }}>Sign in once</h3>
            <p className="small muted" style={{ margin: 0 }}>A browser window opens. Sign in there yourself; your password never reaches this website.</p>
            <div className="row">
              <button className="btn" onClick={() => void login("linkedin")}>{h.sessions.linkedin && <Icon name="check" size={15} />}LinkedIn</button>
              <button className="btn" onClick={() => void login("bdjobs")}>{h.sessions.bdjobs && <Icon name="check" size={15} />}BD Jobs</button>
            </div>
            <Switch checked={settings.helperAutoSubmit !== false} onChange={(v) => setSettings({ helperAutoSubmit: v })} label="Press the final Submit button for me" hint="Turn off to check each filled-in form yourself before it's sent." />
          </>
        ) : (
          <>
            <h3 style={{ marginTop: 6 }}>Set it up (about 5 minutes)</h3>
            <ol className="steps-list small">
              <li>Install <a href="https://nodejs.org" target="_blank" rel="noopener noreferrer">Node.js</a> (the “LTS” version).</li>
              <li><a href={`${REPO}/archive/refs/heads/main.zip`}>Download AutoApply</a> and unzip it.</li>
              <li>Open the <code>helper</code> folder and double-click <strong>start-helper.bat</strong> (Windows) or run <code>./start-helper.sh</code> (Mac / Linux). The first start downloads what it needs.</li>
              <li>Keep that window open and click <strong>Check again</strong> below.</li>
            </ol>
          </>
        )}
        <div className="row">
          <button className="btn" onClick={() => void check()}><Icon name="refresh" size={15} />Check again</button>
        </div>
      </div>
      <details className="more">
        <summary>Advanced <Icon name="chevronDown" size={16} /></summary>
        <label className="field" style={{ marginTop: 10, maxWidth: 360 }}>Helper address
          <input value={settings.helperUrl} onChange={(e) => setSettings({ helperUrl: e.target.value })} />
        </label>
      </details>
    </div>
  );
}

// ---------- Privacy & data ----------
function PrivacyTab() {
  useStore((s) => s.settings); // refresh after encryption changes
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const encrypted = isEncrypted();

  const download = () => {
    const blob = new Blob([exportBackup()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `autoapply-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    toast("Backup downloaded.");
  };

  return (
    <div className="grid cols-2">
      <div className="card stack">
        <h2>Passphrase lock</h2>
        {encrypted ? (
          <>
            <p className="small"><span className="pill good"><Icon name="lock" size={12} />On</span> Your data is encrypted. You enter the passphrase each time you open AutoApply.</p>
            <div className="row">
              <button className="btn" onClick={() => void lockNow()}><Icon name="lock" size={15} />Lock now</button>
              <button className="btn ghost" onClick={() => void disableEncryption().then(() => toast("Passphrase lock turned off.", { kind: "info" }))}>Turn off</button>
            </div>
          </>
        ) : (
          <>
            <p className="small muted" style={{ margin: 0 }}>Protect your CV, details and API key on a shared computer. If you forget the passphrase, the data can't be recovered.</p>
            <input type="password" placeholder="Passphrase (8+ characters)" aria-label="New passphrase" value={pass} onChange={(e) => setPass(e.target.value)} />
            <input type="password" placeholder="Type it again" aria-label="Repeat passphrase" value={pass2} onChange={(e) => setPass2(e.target.value)} />
            {pass2.length > 0 && pass !== pass2 && <span className="small" style={{ color: "var(--bad)" }}>The two passphrases don't match.</span>}
            <button className="btn" disabled={pass.length < 8 || pass !== pass2} onClick={() => void enableEncryption(pass).then(() => { setPass(""); setPass2(""); toast("Passphrase lock is on."); })}>
              Turn on lock
            </button>
          </>
        )}
      </div>

      <div className="card stack">
        <h2>Backup</h2>
        <p className="small muted" style={{ margin: 0 }}>Move your data to another browser or computer. The file isn't encrypted and includes your API key, so keep it private.</p>
        <div className="row">
          <button className="btn" onClick={download}><Icon name="download" size={15} />Download backup</button>
          <button className="btn" onClick={() => fileRef.current?.click()}><Icon name="upload" size={15} />Restore</button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                importBackup(await f.text());
                toast("Backup restored.");
              } catch (err) {
                toast(friendlyError(err), { kind: "bad" });
              }
            }}
          />
        </div>
      </div>

      <div className="card stack">
        <h2>Where your data lives</h2>
        <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
          <li>No account and no server: everything is saved only in this browser.</li>
          <li>Job searches go straight from your browser to the job sites.</li>
          <li>AI requests go straight to Anthropic, using your own key.</li>
          <li>The Desktop Helper only talks to your own computer.</li>
        </ul>
      </div>

      <div className="card stack">
        <h2>Delete everything</h2>
        <p className="small muted" style={{ margin: 0 }}>Removes your profile, CV, jobs, applications and settings from this browser.</p>
        <div><button className="btn danger" onClick={() => { if (confirm("Delete ALL your AutoApply data from this browser? This can't be undone.")) void wipeAll(); }}><Icon name="trash" size={15} />Delete all my data</button></div>
      </div>
    </div>
  );
}

// ---------- Help ----------
function HelpTab() {
  return (
    <div className="stack" style={{ maxWidth: 820 }}>
      <div className="card">
        <h2>How it works</h2>
        <ol className="steps-list" style={{ marginTop: 12 }}>
          <li><strong>Upload your CV</strong> on the <a href="#/home">Home</a> or <a href="#/profile">Profile</a> page. LinkedIn and BD Jobs PDFs work too.</li>
          <li><strong>Say what job you want</strong>: a job title and, if you like, a city.</li>
          <li><strong>Find jobs.</strong> Your AI team searches job sites, scores every job against your CV and writes cover letters for the best ones.</li>
          <li><strong>Review and approve</strong> in <a href="#/applications">Applications</a>. Nothing is sent without your OK.</li>
          <li><strong>Send.</strong> The job page opens with your cover letter copied, or the Desktop Helper fills in and sends the form for you.</li>
          <li><strong>Track replies</strong> on the Sent board. You get a reminder to follow up after a week.</li>
        </ol>
      </div>
      <div className="card">
        <h2>Questions</h2>
        <p><strong>Do I need to pay or sign up?</strong><br /><span className="small muted">No. AutoApply is free and has no account. The optional Claude AI key is billed by Anthropic.</span></p>
        <p><strong>Why can't I just sign in with LinkedIn?</strong><br /><span className="small muted">LinkedIn only shares your name and email with other sites, not your experience, and doesn't let them apply for you. The PDF export plus the Desktop Helper is the safe way.</span></p>
        <p><strong>Does it work on my phone?</strong><br /><span className="small muted">Yes for everything except automatic sending, which needs the Desktop Helper on a computer.</span></p>
        <p><strong>Does it run when the site is closed?</strong><br /><span className="small muted">No. The daily search runs while AutoApply is open in a browser tab.</span></p>
        <p style={{ margin: 0 }}><strong>Can I use Bangla?</strong><br /><span className="small muted">Yes. The Assistant understands English, Bangla and Banglish.</span></p>
      </div>
      <div className="card">
        <h2>Use it responsibly</h2>
        <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
          <li>LinkedIn and BD Jobs don't officially allow automated tools. Keep the daily limit low (10–20) and review what you send.</li>
          <li>Only apply to jobs you really want. Employers notice copy-paste applications.</li>
          <li>Read AI-written cover letters before sending. You're responsible for what you send.</li>
        </ul>
      </div>
      <a className="btn" href={REPO} target="_blank" rel="noopener noreferrer" style={{ alignSelf: "flex-start" }}><Icon name="external" size={15} />Source code on GitHub</a>
    </div>
  );
}

export default function SettingsPage() {
  const [tab, setTab] = useTab<Tab>(TABS, "automation");
  const labels: Record<Tab, string> = { automation: "Automation", ai: "AI", helper: "Desktop Helper", privacy: "Privacy & data", help: "Help" };
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="muted">Everything here is optional. AutoApply works out of the box.</p>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} className={`tab ${tab === t ? "active" : ""}`} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{labels[t]}</button>
        ))}
      </div>
      {tab === "automation" && <Automation />}
      {tab === "ai" && <AiTab />}
      {tab === "helper" && <HelperTab />}
      {tab === "privacy" && <PrivacyTab />}
      {tab === "help" && <HelpTab />}
    </>
  );
}
