// AutoApply Desktop Helper — runs on YOUR computer and only listens on localhost.
// Start it with:  npm start
import http from "node:http";
import { searchBdjobs, searchLinkedin } from "./sources.js";
import { applyToJob, contextOpen, openLogin, sessionStatus } from "./apply.js";

const VERSION = "1.0.0";
const PORT = Number(process.env.PORT || 4317);

// Only these websites may talk to the helper. Add your own with HELPER_ALLOWED_ORIGINS="https://a.com,https://b.com"
const ALLOWED = new Set([
  "https://junaeid-ali.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  ...(process.env.HELPER_ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean),
]);

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    // Chrome "Private Network Access": lets the public website reach this localhost server
    res.setHeader("Access-Control-Allow-Private-Network", "true");
    return true;
  }
  return !origin; // allow tools like curl (no Origin header), block other websites
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

function readBody(req, limit = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("Request too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

// One application at a time, so the browser window isn't fighting itself
let queue = Promise.resolve();
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

const server = http.createServer(async (req, res) => {
  if (!cors(req, res)) return send(res, 403, { error: "This website is not allowed to use the helper. Add it to HELPER_ALLOWED_ORIGINS." });
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (req.method === "GET" && url.pathname === "/health") {
      return send(res, 200, { ok: true, version: VERSION, browserReady: contextOpen(), sessions: await sessionStatus() });
    }

    const search = url.pathname.match(/^\/jobs\/(bdjobs|linkedin)$/);
    if (req.method === "GET" && search) {
      const q = url.searchParams.get("q") || "";
      const location = url.searchParams.get("location") || "Bangladesh";
      const limit = Math.min(50, Number(url.searchParams.get("limit") || 25));
      if (!q.trim()) return send(res, 400, { error: "Missing q" });
      const jobs = search[1] === "bdjobs" ? await searchBdjobs(q, location, limit) : await searchLinkedin(q, location, limit);
      log(`search ${search[1]} "${q}" → ${jobs.length} jobs`);
      return send(res, 200, { jobs });
    }

    const login = url.pathname.match(/^\/session\/(linkedin|bdjobs)\/login$/);
    if (req.method === "POST" && login) {
      return send(res, 200, { message: await openLogin(login[1]) });
    }

    if (req.method === "POST" && url.pathname === "/apply") {
      const body = await readBody(req);
      log(`apply → ${body?.job?.title} @ ${body?.job?.company}`);
      const result = await serial(() => applyToJob(body));
      log(`   ${result.status}: ${result.message}`);
      return send(res, 200, result);
    }

    send(res, 404, { error: "Not found" });
  } catch (e) {
    log("error: " + e.message);
    send(res, 500, { error: e.message });
  }
});

function log(msg) {
  console.log(`[${new Date().toLocaleTimeString()}] ${msg}`);
}

server.listen(PORT, "127.0.0.1", () => {
  console.log(`
  ⚡ AutoApply Desktop Helper v${VERSION}
  Listening on http://localhost:${PORT} (only this computer can connect)

  Now open the AutoApply website → Settings → Desktop Helper → "Check again".
  Keep this window open while you use auto-apply. Press Ctrl+C to stop.
`);
});
