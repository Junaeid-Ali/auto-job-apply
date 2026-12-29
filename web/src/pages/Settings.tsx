import { useEffect, useRef, useState } from "react";
import { disableEncryption, enableEncryption, exportBackup, importBackup, isEncrypted, lockNow, setState, useStore, wipeAll } from "../lib/store";
import { MODELS, client, friendlyError, model } from "../lib/ai";
import { helperHealth, helperLogin, type HelperHealth } from "../lib/helper";
import { requestNotifications } from "../lib/notify";

export default function SettingsPage() {
  const settings = useStore((s) => s.settings);
  const [showKey, setShowKey] = useState(false);
  const [keyMsg, setKeyMsg] = useState("");
  const [helper, setHelper] = useState<HelperHealth | null | undefined>(undefined);
  const [helperMsg, setHelperMsg] = useState("");
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [encMsg, setEncMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const encrypted = isEncrypted();

  const set = (patch: Partial<typeof settings>) => setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));

  const checkHelper = async () => {
    setHelper(undefined);
    setHelper(await helperHealth());
  };
  useEffect(() => {
    void checkHelper();
  }, [settings.helperUrl]);

  const testKey = async () => {
    setKeyMsg("Checking…");
    try {
      const m = await client().models.retrieve(model());
      setKeyMsg(`✅ Key works. Model available: ${m.display_name}`);
    } catch (e) {
      setKeyMsg("❌ " + friendlyError(e));
    }
  };

  const login = async (site: "linkedin" | "bdjobs") => {
    try {
      const r = await helperLogin(site);
      setHelperMsg(r.message);
    } catch (e) {
      setHelperMsg("❌ " + friendlyError(e));
    }
  };

  const download = () => {
    const blob = new Blob([exportBackup()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `autoapply-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p className="muted">Everything here is saved only in this browser.</p>
        </div>
      </div>

      <div className="grid cols-2">
        <div className="card stack">
          <h2>🧠 Claude AI</h2>
          <p className="small muted">
            Optional. With a key you get AI profile reading, tailored cover letters, AI match scores and a smart chat assistant.
            Get a key at <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener noreferrer">console.anthropic.com</a>. You pay Anthropic directly for what you use.
          </p>
          <label className="field">API key
            <div className="row" style={{ flexWrap: "nowrap" }}>
              <input type={showKey ? "text" : "password"} value={settings.anthropicApiKey} placeholder="sk-ant-..." onChange={(e) => set({ anthropicApiKey: e.target.value.trim() })} autoComplete="off" />
              <button className="btn sm" onClick={() => setShowKey(!showKey)}>{showKey ? "Hide" : "Show"}</button>
            </div>
          </label>
          <label className="field">Model
            <select value={settings.model} onChange={(e) => set({ model: e.target.value })}>
              {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          <div className="row">
            <button className="btn" disabled={!settings.anthropicApiKey} onClick={() => void testKey()}>Test key</button>
            {settings.anthropicApiKey && <button className="btn ghost danger" onClick={() => set({ anthropicApiKey: "" })}>Remove key</button>}
            <span className="small">{keyMsg}</span>
          </div>
          <p className="small muted">The key goes only from your browser to api.anthropic.com. Turn on encryption below to protect it on shared computers.</p>
        </div>

        <div className="card stack">
          <h2>🖥️ Local Helper</h2>
          <p className="small muted">A small program that runs on your own computer. It searches BD Jobs & LinkedIn and fills in / submits applications in a real browser window where you are signed in. <a href="#/help">Setup guide</a></p>
          <label className="field">Helper address
            <input value={settings.helperUrl} onChange={(e) => set({ helperUrl: e.target.value })} />
          </label>
          <div className="row">
            <button className="btn" onClick={() => void checkHelper()}>Check connection</button>
            {helper === undefined ? <span className="badge">Checking…</span> : helper ? <span className="badge good">Connected · v{helper.version}</span> : <span className="badge bad">Not running</span>}
          </div>
          {helper && (
            <div className="stack">
              <div className="small">Sign in once in the helper's browser window (your password is typed only into the real site):</div>
              <div className="row">
                <button className="btn sm" onClick={() => void login("linkedin")}>{helper.sessions.linkedin ? "✓ " : ""}Sign in to LinkedIn</button>
                <button className="btn sm" onClick={() => void login("bdjobs")}>{helper.sessions.bdjobs ? "✓ " : ""}Sign in to BD Jobs</button>
              </div>
              {helperMsg && <div className="small">{helperMsg}</div>}
            </div>
          )}
        </div>

        <div className="card stack">
          <h2>🔔 Notifications</h2>
          <label className="check">
            <input
              type="checkbox"
              checked={settings.notifications}
              onChange={async (e) => {
                if (e.target.checked && !(await requestNotifications())) {
                  alert("Your browser blocked notifications. Allow them in the site settings.");
                  return;
                }
                set({ notifications: e.target.checked });
              }}
            />
            Notify me when new matches are ready
          </label>
        </div>

        <div className="card stack">
          <h2>🔒 Privacy & encryption</h2>
          {encrypted ? (
            <>
              <p className="small"><span className="badge good">Encrypted</span> Your data is encrypted with your passphrase (AES-256).</p>
              <div className="row">
                <button className="btn" onClick={lockNow}>Lock now</button>
                <button className="btn ghost" onClick={() => void disableEncryption().then(() => setEncMsg("Encryption turned off."))}>Turn off encryption</button>
              </div>
            </>
          ) : (
            <>
              <p className="small muted">Encrypt your profile, resume and API key with a passphrase. You'll need it each time you open the site. If you forget it, the data cannot be recovered.</p>
              <input type="password" placeholder="New passphrase (8+ characters)" value={pass} onChange={(e) => setPass(e.target.value)} />
              <input type="password" placeholder="Repeat passphrase" value={pass2} onChange={(e) => setPass2(e.target.value)} />
              <button
                className="btn"
                disabled={pass.length < 8 || pass !== pass2}
                onClick={() => void enableEncryption(pass).then(() => { setPass(""); setPass2(""); setEncMsg("✅ Encryption is on."); })}
              >
                Turn on encryption
              </button>
            </>
          )}
          {encMsg && <div className="small">{encMsg}</div>}
        </div>

        <div className="card stack">
          <h2>💾 Backup</h2>
          <p className="small muted">Move your data to another browser or computer. The backup file is not encrypted and contains your API key: keep it safe.</p>
          <div className="row">
            <button className="btn" onClick={download}>Download backup</button>
            <button className="btn" onClick={() => fileRef.current?.click()}>Restore backup</button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  importBackup(await f.text());
                  alert("Backup restored.");
                } catch (err) {
                  alert(friendlyError(err));
                }
                e.target.value = "";
              }}
            />
          </div>
          <button className="btn danger" onClick={() => { if (confirm("Delete ALL your data from this browser? This cannot be undone.")) wipeAll(); }}>Delete all my data</button>
        </div>
      </div>
    </>
  );
}
