const REPO = "https://github.com/Junaeid-Ali/auto-job-apply";

export default function HelpPage() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Help & Setup</h1>
          <p className="muted">How AutoApply works, and how to turn on full auto-apply for BD Jobs and LinkedIn.</p>
        </div>
        <a className="btn" href={REPO} target="_blank" rel="noopener noreferrer">⭐ Source code on GitHub</a>
      </div>

      <div className="card">
        <h2>How it works</h2>
        <ol className="steps" style={{ marginTop: 10 }}>
          <li><strong>Import your profile:</strong> upload your resume, your LinkedIn profile PDF or your BD Jobs CV on <a href="#/profile">My Profile</a>.</li>
          <li><strong>Set preferences:</strong> job titles, locations, minimum match score and a daily limit on <a href="#/preferences">Preferences</a>.</li>
          <li><strong>The agents work:</strong> Scout finds jobs, Matcher scores them, Writer drafts cover letters and puts good matches in your <a href="#/review">Review Queue</a>.</li>
          <li><strong>You approve:</strong> read each one, edit the letter, and approve. Nothing is sent without your OK (unless you turn on auto-approve).</li>
          <li><strong>Applier sends it:</strong> with the Local Helper running, it opens the job in a real browser, fills in the form, attaches your resume and submits. Without it, the job page opens in a new tab and your cover letter is copied, ready to paste.</li>
          <li><strong>Track results:</strong> move applications on the <a href="#/tracker">Tracker</a> board. The Tracker agent reminds you to follow up after a week.</li>
        </ol>
      </div>

      <div className="card">
        <h2>🖥️ Set up the Local Helper (for BD Jobs, LinkedIn & auto-apply)</h2>
        <p className="muted small">The helper runs on your own Windows, Mac or Linux computer. It needs <a href="https://nodejs.org" target="_blank" rel="noopener noreferrer">Node.js 20+</a>.</p>
        <ol className="steps" style={{ marginTop: 10 }}>
          <li>Download the project: <a href={`${REPO}/archive/refs/heads/main.zip`}>ZIP download</a> (or <code>git clone {REPO}</code>) and unzip it.</li>
          <li>Open the <code>helper</code> folder and double-click <strong>start-helper.bat</strong> (Windows) or run <code>./start-helper.sh</code> (Mac/Linux). The first start installs everything automatically. Or, in a terminal:
            <pre>npm install{"\n"}npx playwright install chromium{"\n"}npm start</pre>
          </li>
          <li>Leave the terminal open. Go to <a href="#/settings">Settings</a> → Local Helper → <strong>Check connection</strong>.</li>
          <li>Click <strong>Sign in to LinkedIn</strong> / <strong>Sign in to BD Jobs</strong>. A browser window opens. Sign in there yourself, once. The helper remembers the session on your computer, so it never sees or stores your password.</li>
        </ol>
      </div>

      <div className="grid cols-2">
        <div className="card">
          <h2>🔐 Privacy</h2>
          <ul className="small">
            <li>There is no server and no account. Your profile, resume, applications and API key are stored only in this browser (localStorage).</li>
            <li>Turn on encryption in Settings to protect them with a passphrase.</li>
            <li>Job searches go straight from your browser to the job boards. AI requests go straight to Anthropic, using your own key.</li>
            <li>The Local Helper only listens on your own computer (localhost).</li>
          </ul>
        </div>
        <div className="card">
          <h2>⚠️ Use it responsibly</h2>
          <ul className="small">
            <li>LinkedIn and BD Jobs don't officially allow automated tools. Heavy automation can get an account limited. Keep the daily limit low (10–20) and review what you send.</li>
            <li>Only apply to jobs you really want. Quality beats quantity, and employers notice copy-paste spam.</li>
            <li>Always check AI-written cover letters. They only use facts from your profile, but you are responsible for what you send.</li>
            <li>Job listings from Remotive, Arbeitnow and Jobicy link back to their original pages. Please apply there.</li>
          </ul>
        </div>
      </div>

      <div className="card">
        <h2>FAQ</h2>
        <p><strong>Why can't I just log in with LinkedIn?</strong><br /><span className="muted small">LinkedIn's sign-in only shares your name, email and photo with other websites, not your experience or skills, and it doesn't let other sites apply to jobs. The PDF export plus the Local Helper is the reliable way.</span></p>
        <p><strong>Do I need a Claude API key?</strong><br /><span className="muted small">No. Everything works without it using built-in rules and templates. With a key, profile reading, cover letters, match scoring and the chat assistant become much smarter.</span></p>
        <p><strong>Does it run when my computer is off?</strong><br /><span className="muted small">No. Autopilot runs once a day while this site is open in a browser tab, and the Local Helper must be running to auto-apply.</span></p>
        <p><strong>Can I use it on my phone?</strong><br /><span className="muted small">Yes, for profile, job search, review, tracking and chat. Auto-apply needs the Local Helper on a computer.</span></p>
      </div>
    </>
  );
}
