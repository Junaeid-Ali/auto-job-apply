import { useEffect, useRef, useState, type FormEvent } from "react";
import { askAssistant } from "../lib/assistant";
import { hasAi } from "../lib/ai";
import { nowIso, setState, uid, useStore } from "../lib/store";
import { Icon } from "./icons";
import type { ChatMessage } from "../lib/types";

const SUGGESTIONS = [
  "Find jobs for me",
  "Show my best matches",
  "Which skills should I learn?",
  "ঢাকায় accountant চাকরি খুঁজো",
];

/** Very small, safe markdown: **bold**, links and line breaks. */
function renderText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s)]+)/g);
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (/^https?:\/\//.test(p)) return <a key={i} href={p} target="_blank" rel="noopener noreferrer">{p.length > 50 ? p.slice(0, 50) + "…" : p}</a>;
    return <span key={i}>{p}</span>;
  });
}

const TOOL_LABELS: Record<string, string> = {
  get_profile: "read your profile",
  get_stats: "checked your stats",
  search_jobs: "searched jobs",
  list_matches: "looked at matches",
  explain_match: "explained a match",
  prepare_application: "prepared an application",
  list_applications: "checked applications",
  set_application_status: "updated an application",
  update_preferences: "changed your preferences",
  run_agents: "ran the AI team",
};

export function ChatPanel() {
  const chat = useStore((s) => s.chat);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" });
  }, [chat.length, busy]);

  const send = async (msg: string) => {
    const q = msg.trim();
    if (!q || busy) return;
    setText("");
    const history = chat;
    const userMsg: ChatMessage = { id: uid(), role: "user", text: q, at: nowIso() };
    setState((s) => ({ ...s, chat: [...s.chat, userMsg].slice(-100) }));
    setBusy(true);
    const res = await askAssistant(history, q);
    setBusy(false);
    setState((s) => ({ ...s, chat: [...s.chat, { id: uid(), role: "assistant" as const, text: res.text, at: nowIso(), tools: res.tools }].slice(-100) }));
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(text);
  };

  return (
    <div className="chat">
      <div className="row between" style={{ marginBottom: 8 }}>
        {hasAi() ? (
          <span className="pill good"><Icon name="sparkles" size={12} />AI on</span>
        ) : (
          <span className="small muted">Simple mode. <a href="#/settings?tab=ai">Add an AI key</a> for full conversations.</span>
        )}
        {chat.length > 0 && <button className="btn sm ghost" onClick={() => setState((s) => ({ ...s, chat: [] }))}>New chat</button>}
      </div>
      <div className="msgs" ref={box}>
        {chat.length === 0 && (
          <div className="stack" style={{ marginTop: 12 }}>
            <div className="bubble assistant">
              Hi! I can search jobs, explain why a job matches you, prepare applications and give career advice. Try one of these:
            </div>
            <div className="chips">
              {SUGGESTIONS.map((s) => (
                <button key={s} className="toggle-chip" onClick={() => void send(s)}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {chat.map((m) => (
          <div key={m.id} className={`bubble ${m.role}`}>
            {renderText(m.text)}
            {m.tools && m.tools.length > 0 && <div className="tools">{Array.from(new Set(m.tools)).map((t) => TOOL_LABELS[t] ?? t).join(" · ")}</div>}
          </div>
        ))}
        {busy && <div className="bubble assistant typing">Working on it…</div>}
      </div>
      <form onSubmit={onSubmit}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask anything…" aria-label="Message" disabled={busy} />
        <button className="btn primary icon" style={{ padding: "0 14px" }} disabled={busy || !text.trim()} aria-label="Send"><Icon name="send" /></button>
      </form>
    </div>
  );
}
