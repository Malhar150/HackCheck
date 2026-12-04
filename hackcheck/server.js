// HTTP routes only. The agent logic lives in pipeline.js.

import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Load .env before the other modules read process.env (no dotenv needed).
const envPath = fileURLToPath(new URL(".env", import.meta.url));
if (existsSync(envPath)) process.loadEnvFile(envPath);

// Imported after .env is loaded, because these modules read process.env at load time.
const { default: express } = await import("express");
const { runCheck } = await import("./pipeline.js");
const { MODEL } = await import("./ollama.js");
const { saveReport, listReports, getReport } = await import("./storage.js");

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "1mb" }));
app.use(express.static(fileURLToPath(new URL("public", import.meta.url))));

// Run a check and stream progress as Server-Sent Events.
app.post("/api/check", async (req, res) => {
  const { problem, idea, skills, duration } = req.body || {};
  if (typeof problem !== "string" || typeof idea !== "string" || !problem.trim() || !idea.trim()) {
    return res.status(400).json({ error: "Add both the problem statement and your idea." });
  }
  const submission = {
    problem: problem.trim(),
    idea: idea.trim(),
    skills: String(skills || "").trim(),
    duration: String(duration || "").trim(),
  };

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  const send = (event, data) => {
    if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  // Stop all work (Ollama + GitHub requests) if the browser goes away.
  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableFinished) controller.abort();
  });

  try {
    const result = await runCheck(submission, send, controller.signal);
    const saved = await saveReport({ submission, ...result });
    send("done", { id: saved.id, model: MODEL, warnings: result.warnings });
  } catch (err) {
    if (controller.signal.aborted) {
      console.log("Client disconnected, check cancelled.");
      return;
    }
    console.error(err);
    send("error", { message: err.message || "Something went wrong." });
  }
  res.end();
});

// Summaries of past checks, newest first.
app.get("/api/reports", async (req, res) => {
  try {
    res.json(await listReports());
  } catch (err) {
    res.status(500).json({ error: `Couldn't read saved reports: ${err.message}` });
  }
});

// One full past check.
app.get("/api/reports/:id", async (req, res) => {
  try {
    const report = await getReport(req.params.id);
    if (!report) return res.status(404).json({ error: "Report not found." });
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: `Couldn't read saved reports: ${err.message}` });
  }
});

app.listen(PORT, () => {
  console.log(`HackCheck running at http://localhost:${PORT} (model: ${MODEL})`);
});
