import { useEffect, useState, type FormEvent } from "react";
import { isLocked, unlock, useStore, wipeAll } from "./lib/store";
import { startAutopilot } from "./lib/agents";
import { ChatPanel } from "./components/ChatPanel";
import Dashboard from "./pages/Dashboard";
import ProfilePage from "./pages/Profile";
import PreferencesPage from "./pages/Preferences";
import JobsPage from "./pages/Jobs";
import ReviewPage from "./pages/Review";
import TrackerPage from "./pages/Tracker";
import AgentsPage from "./pages/Agents";
import AssistantPage from "./pages/Assistant";
import SettingsPage from "./pages/Settings";
import HelpPage from "./pages/Help";

const ROUTES = [
  { path: "dashboard", label: "Dashboard", icon: "🏠", el: Dashboard },
  { path: "profile", label: "My Profile", icon: "👤", el: ProfilePage },
  { path: "preferences", label: "Preferences", icon: "🎯", el: PreferencesPage },
  { path: "jobs", label: "Find Jobs", icon: "🔎", el: JobsPage },
  { path: "review", label: "Review Queue", icon: "✅", el: ReviewPage },
  { path: "tracker", label: "Tracker", icon: "📋", el: TrackerPage },
  { path: "agents", label: "AI Agents", icon: "🤖", el: AgentsPage },
  { path: "assistant", label: "Assistant", icon: "💬", el: AssistantPage },
  { path: "settings", label: "Settings", icon: "⚙️", el: SettingsPage },
  { path: "help", label: "Help & Setup", icon: "❓", el: HelpPage },
] as const;

function useHashRoute(): string {
  const get = () => window.location.hash.replace(/^#\/?/, "").split("?")[0] || "dashboard";
  const [route, setRoute] = useState(get);
  useEffect(() => {
    const on = () => {
      setRoute(get());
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
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!(await unlock(pass))) setErr("Wrong passphrase.");
  };
  return (
    <div className="lock">
      <form className="card stack" onSubmit={submit}>
        <div className="brand"><div className="logo">⚡</div>AutoApply</div>
        <h2>🔒 Your data is locked</h2>
        <p className="muted small">Your profile and applications are encrypted in this browser. Enter your passphrase to unlock.</p>
        <input type="password" autoFocus value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Passphrase" />
        {err && <div className="badge bad">{err}</div>}
        <button className="btn primary">Unlock</button>
        <button type="button" className="btn danger sm" onClick={() => { if (confirm("Forgot your passphrase? This deletes ALL data stored in this browser and starts fresh.")) wipeAll(); }}>
          Forgot passphrase — reset everything
        </button>
      </form>
    </div>
  );
}

export default function App() {
  const route = useHashRoute();
  const [menuOpen, setMenuOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  // Re-render when the lock state changes
  useStore((s) => s.settings);
  const queueCount = useStore((s) => Object.values(s.applications).filter((a) => a.status === "ready").length);

  useEffect(() => {
    const id = startAutopilot();
    return () => clearInterval(id);
  }, []);

  useEffect(() => setMenuOpen(false), [route]);

  if (isLocked()) return <LockScreen />;

  const current = ROUTES.find((r) => r.path === route) ?? ROUTES[0];
  const Page = current.el;

  return (
    <div className="app">
      <div className="mobile-bar">
        <button className="btn sm" onClick={() => setMenuOpen(!menuOpen)} aria-label="Menu">☰</button>
        <span>⚡ AutoApply</span>
      </div>
      <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
        <div className="brand"><div className="logo">⚡</div>AutoApply</div>
        {ROUTES.map((r) => (
          <a key={r.path} href={`#/${r.path}`} className={`nav-item ${current.path === r.path ? "active" : ""}`}>
            <span>{r.icon}</span>
            {r.label}
            {r.path === "review" && queueCount > 0 && <span className="count">{queueCount}</span>}
          </a>
        ))}
        <div className="foot">Your data stays in this browser. <a href="#/help">How it works</a></div>
      </aside>
      <main className="main">
        <Page />
      </main>
      {current.path !== "assistant" && (
        <>
          {chatOpen && (
            <div className="card mini-chat">
              <ChatPanel compact />
            </div>
          )}
          <button className="fab" onClick={() => setChatOpen(!chatOpen)} aria-label="Open assistant" title="Career Assistant">
            {chatOpen ? "×" : "💬"}
          </button>
        </>
      )}
    </div>
  );
}
