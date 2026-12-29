import { ChatPanel } from "../components/ChatPanel";

export default function AssistantPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Assistant</h1>
          <p className="muted">Ask for jobs, advice or help with an application. English, বাংলা or Banglish.</p>
        </div>
      </div>
      <div className="card">
        <ChatPanel />
      </div>
    </>
  );
}
