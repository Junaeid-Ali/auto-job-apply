import { useEffect, useState, type FormEvent, type JSX } from "react";
import { isLocked, unlock, useStore, wipeAll } from "./lib/store";
import { startAutopilot } from "./lib/agents";
import { Icon, type IconName } from "./components/icons";
import { Toaster } from "./components/Toast";
import HomePage from "./pages/Home";
import JobsPage from "./pages/Jobs";
import ApplicationsPage from "./pages/Applications";
import AssistantPage from "./pages/Assistant";
import ProfilePage from "./pages/Profile";
import SettingsPage from "./pages/Settings";

const ROUTES: { path: string; label: string; short: string; icon: IconName; el: () => JSX.Element }[] = [
  { path: "home", label: "Home", short: "Home", icon: "home", el: HomePage },
  { path: "jobs", label: "Jobs", short: "Jobs", icon: "search", el: JobsPage },
  { path: "applications", label: "Applications", short: "Applied", icon: "inbox", el: ApplicationsPage },
  { path: "assistant", label: "Assistant", short: "Assistant", icon: "chat", el: AssistantPage },
  { path: "profile", label: "Profile", short: "Profile", icon: "user", el: ProfilePage },
  { path: "settings", label: "Settings", short: "Settings", icon: "settings", el: SettingsPage },
];

// Old links keep working
const ALIASES: Record<string, string> = {
  dashboard: "home",
  review: "applications",
  tracker: "applications",
  preferences: "profile",
  agents: "settings",
  help: "settings",
};

function readRoute() {
  const raw = window.location.hash.replace(/^#\/?/, "").split("?")[0] || "home";
  return ALIASES[raw] ?? raw;
}

function useHashRoute(): string {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const on = () => {
      setRoute(readRoute());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

function LockScreen() {
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (!(await unlock(pass))) setErr("That passphrase isn't right. Try again.");
    setBusy(false);
  };
  return (
    <div className="lock">
      <form className="card stack" onSubmit={submit}>
        <div className="brand" style={{ padding: 0 }}><div className="logo"><Icon name="bolt" size={17} /></div>AutoApply</div>
        <h2>Your data is locked</h2>
        <p className="muted small">Enter your passphrase to open your profile and applications.</p>
        <input type="password" autoFocus value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Passphrase" aria-label="Passphrase" />
        {err && <div className="inline-msg bad" style={{ marginTop: 0 }}>{err}</div>}
        <button className="btn primary" disabled={busy || !pass}>{busy ? "Unlocking…" : "Unlock"}</button>
        <button type="button" className="linkbtn muted small" onClick={() => { if (confirm("Forgot your passphrase? This deletes ALL data saved in this browser so you can start fresh.")) void wipeAll(); }}>
          Forgot passphrase? Start over
        </button>
      </form>
    </div>
  );
}

export default function App() {
  const route = useHashRoute();
  useStore((s) => s.settings); // re-render when locked/unlocked
  const todo = useStore((s) => {
    let n = 0;
    for (const a of Object.values(s.applications)) if (a.status === "ready" || a.status === "approved") n++;
    return n;
  });

  useEffect(() => startAutopilot(), []);

  if (isLocked()) return <LockScreen />;

  const current = ROUTES.find((r) => r.path === route) ?? ROUTES[0];
  const Page = current.el;
  const badge = (path: string) => (path === "applications" && todo > 0 ? <span className="count" aria-label={`${todo} need attention`}>{todo}</span> : null);

  return (
    <div className="app">
      <header className="topbar">
        <a href="#/home" className="brand"><div className="logo"><Icon name="bolt" size={16} /></div>AutoApply</a>
        <a href="#/settings" className={`btn ghost icon ${current.path === "settings" ? "active" : ""}`} aria-label="Settings"><Icon name="settings" size={20} /></a>
      </header>
      <aside className="sidebar">
        <a href="#/home" className="brand"><div className="logo"><Icon name="bolt" size={17} /></div>AutoApply</a>
        <nav>
          {ROUTES.map((r) => (
            <a key={r.path} href={`#/${r.path}`} className={`nav-item ${current.path === r.path ? "active" : ""}`} aria-current={current.path === r.path ? "page" : undefined}>
              <Icon name={r.icon} />
              {r.label}
              {badge(r.path)}
            </a>
          ))}
        </nav>
        <div className="foot"><Icon name="lock" size={14} /><span>Your data stays private, in this browser only.</span></div>
      </aside>
      <main className="main">
        <Page />
      </main>
      <nav className="tabbar">
        {ROUTES.filter((r) => r.path !== "settings").map((r) => (
          <a key={r.path} href={`#/${r.path}`} className={current.path === r.path ? "active" : ""} aria-current={current.path === r.path ? "page" : undefined}>
            <Icon name={r.icon} size={21} />
            <span>{r.short}</span>
            {badge(r.path)}
          </a>
        ))}
      </nav>
      <Toaster />
    </div>
  );
}
