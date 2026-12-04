// The agent pipeline: Planner -> GitHub research -> 4 reviewers -> Lead.
// Every step reports progress through `emit(event, data)`, which server.js
// turns into Server-Sent Events. Model calls run strictly one at a time
// so a 16GB machine only ever holds one generation in memory.

import { chatJSON } from "./ollama.js";
import { searchGitHub, RateLimitError } from "./tools.js";
import {
  planner, personas, lead, REVIEW_FORMAT,
  validatePlan, validateReview, validateReport,
} from "./personas.js";

// The submission as plain text, shared by every agent prompt.
function describeSubmission(s) {
  return `Problem statement:
${s.problem}

Team's idea:
${s.idea}

Team skills: ${s.skills || "not given"}
Hackathon length: ${s.duration || "not given"}`;
}

// The research findings as a numbered list the model can cite.
function describeResearch(repos) {
  if (!repos.length) return "Similar GitHub projects: none found.";
  const lines = repos.map(
    (r, i) => `${i + 1}. ${r.name} (${r.stars} stars) ${r.url}\n   ${r.description || "no description"}`
  );
  return `Similar GitHub projects found:\n${lines.join("\n")}`;
}

/**
 * Run the full check.
 * @param {object} submission - { problem, idea, skills, duration }
 * @param {(event: string, data: any) => void} emit - progress callback
 * @param {AbortSignal} signal - aborted when the client disconnects
 * @returns {{ research, reviews, report, warnings }}
 */
export async function runCheck(submission, emit, signal) {
  const context = describeSubmission(submission);
  const warnings = [];
  const stopIfCancelled = () => signal?.throwIfAborted();

  // 1) Planner agent decides what to search for.
  emit("status", { step: "plan", message: "Planning searches…" });
  const plan = await chatJSON({
    label: planner.name,
    system: planner.role,
    user: `${context}\n\n${planner.format}`,
    validate: validatePlan,
    signal,
  });
  stopIfCancelled();

  // 2) Research tool: search GitHub. A rate limit is a warning, not a failure.
  emit("status", { step: "search", message: "Searching GitHub…", queries: plan.queries });
  let research = [];
  try {
    research = await searchGitHub(plan.queries, signal);
  } catch (err) {
    if (signal?.aborted) throw err;
    const message = err instanceof RateLimitError ? err.message : `GitHub search failed: ${err.message}`;
    warnings.push(message);
    emit("status", { step: "search", warning: true, message: `${message} Continuing without research.` });
  }
  emit("research", { keywords: plan.keywords, queries: plan.queries, repos: research });
  stopIfCancelled();

  // 3) Reviewer personas, one after another. Each card is sent as soon as it's ready.
  const researchText = describeResearch(research);
  const reviews = [];
  for (const persona of Object.values(personas)) {
    emit("status", { step: "review", message: persona.status });
    const review = await chatJSON({
      label: persona.name,
      system: persona.role,
      user: `Review this hackathon idea.\n\n${context}\n\n${researchText}\n\n${REVIEW_FORMAT}`,
      validate: validateReview,
      signal,
    });
    const card = { persona: persona.name, ...review };
    reviews.push(card);
    emit("review", card);
    stopIfCancelled();
  }

  // 4) Lead agent merges everything into one report.
  emit("status", { step: "lead", message: lead.status });
  const report = await chatJSON({
    label: lead.name,
    system: lead.role,
    user: `${context}\n\n${researchText}\n\nPanel reviews (JSON):\n${JSON.stringify(reviews, null, 2)}\n\n${lead.format}`,
    validate: validateReport,
    signal,
  });

  // Keep only similar projects whose URL really came from the GitHub search,
  // so the model can't invent repos.
  const realUrls = new Set(research.map((r) => r.url));
  report.similar_projects = report.similar_projects.filter((p) => realUrls.has(p.url));

  emit("report", report);
  return { research, reviews, report, warnings };
}
