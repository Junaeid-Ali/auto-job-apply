import { useEffect, useRef, useState, type FormEvent } from "react";
import { askAssistant } from "../lib/assistant";
import { hasAi } from "../lib/ai";
import { nowIso, setState, uid, useStore } from "../lib/store";
import type { ChatMessage } from "../lib/types";

const SUGGESTIONS = [
  "Find remote React developer jobs",
  "Show my best matches",
  "What skills should I learn to get more matches?",
  "Run the agents now",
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

export function ChatPanel({ compact }: { compact?: boolean }) {
  const chat = useStore((s) => s.chat);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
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
        <span className={`badge ${hasAi() ? "good" : "warn"}`}>{hasAi() ? "AI mode" : "Basic mode (no API key)"}</span>
        {chat.length > 0 && <button className="btn sm ghost" onClick={() => setState((s) => ({ ...s, chat: [] }))}>Clear chat</button>}
      </div>
      <div className="msgs">
        {chat.length === 0 && (
          <div className="stack" style={{ marginTop: compact ? 0 : 20 }}>
            <div className="bubble assistant">
              Hi! I'm your Career Assistant 👋 I can search jobs, explain matches, prepare applications and give career advice. Try one of these:
            </div>
            <div className="chips">
              {SUGGESTIONS.map((s) => (
                <button key={s} className="btn sm" onClick={() => void send(s)}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {chat.map((m) => (
          <div key={m.id} className={`bubble ${m.role}`}>
            {renderText(m.text)}
            {m.tools && m.tools.length > 0 && <div className="tools">🔧 {Array.from(new Set(m.tools)).join(", ")}</div>}
          </div>
        ))}
        {busy && <div className="bubble assistant typing">Thinking and working…</div>}
        <div ref={end} />
      </div>
      <form onSubmit={onSubmit}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask anything… e.g. “find Laravel jobs in Dhaka”" disabled={busy} />
        <button className="btn primary" disabled={busy || !text.trim()}>Send</button>
      </form>
    </div>
  );
}
