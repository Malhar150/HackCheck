// Saves finished checks to data/reports.json so they can be reopened later.
// A single JSON file is plenty for a local, single-user app.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const DATA_DIR = new URL("./data/", import.meta.url);
const FILE = new URL("reports.json", DATA_DIR);

async function loadAll() {
  try {
    return JSON.parse(await readFile(FILE, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return []; // no reports saved yet
    throw err;
  }
}

export async function saveReport({ submission, research, reviews, report }) {
  const all = await loadAll();
  const entry = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    submission,
    research,
    reviews,
    report,
  };
  all.unshift(entry); // newest first
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(FILE, JSON.stringify(all, null, 2));
  return entry;
}

// Short summaries for the "Past checks" list.
export async function listReports() {
  return (await loadAll()).map((r) => ({
    id: r.id,
    createdAt: r.createdAt,
    idea: r.submission.idea.slice(0, 100),
    score: r.report.overall_score,
  }));
}

export async function getReport(id) {
  return (await loadAll()).find((r) => r.id === id) || null;
}
