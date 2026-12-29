import { ChatPanel } from "../components/ChatPanel";

export default function AssistantPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Career Assistant</h1>
          <p className="muted">Chat in English, Bangla or Banglish. The assistant can search jobs, explain matches, prepare applications and change your settings for you.</p>
        </div>
      </div>
      <div className="card">
        <ChatPanel />
      </div>
    </>
  );
}
