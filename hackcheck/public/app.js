// HackCheck frontend. No framework, no build step.
// Safety rule: model and GitHub text is only ever set with textContent / a.href,
// never innerHTML, so nothing it returns can inject HTML.

const form = document.getElementById("form");
const btn = document.getElementById("submit");
const output = document.getElementById("output");
const pastList = document.getElementById("past-list");

// ---------- Small DOM helpers ----------

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function card(title, className) {
  const section = el("section", `result ${className || ""}`);
  if (title) section.append(el("h2", "panel-title", title));
  return section;
}

function list(items) {
  const ul = el("ul");
  (items || []).forEach((text) => ul.append(el("li", "", text)));
  return ul;
}

function section(title, items, className) {
  const div = el("div", className);
  div.append(el("h3", "", title), list(items));
  return div;
}

// Only allow real web links (blocks javascript: and other schemes).
function safeLink(url, text) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      const a = el("a", "", text);
      a.href = parsed.href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      return a;
    }
  } catch {}
  return el("span", "", text);
}

function scoreStamp(value) {
  const score = el("div", "score");
  const span = el("span", "", String(Number(value) || "?"));
  span.append(el("small", "", "/10"));
  score.append(span);
  return score;
}

function showError(message) {
  const box = card();
  box.append(el("p", "error", message));
  output.append(box);
}

// ---------- Renderers ----------

function renderReview(r) {
  const wrap = el("article");
  const head = el("div", "review-head");
  const text = el("div");
  text.append(el("p", "persona", r.persona), el("p", "verdict", r.verdict));
  head.append(scoreStamp(r.score), text);
  wrap.append(
    head,
    section("Strengths", r.strengths, "strengths"),
    section("Weaknesses", r.weaknesses, "weaknesses"),
    section("How to improve", r.suggestions)
  );
  return wrap;
}

function renderResearch({ keywords, repos }) {
  const box = card("Similar projects on GitHub");
  if (keywords?.length) box.append(el("p", "hint", `Keywords: ${keywords.join(", ")}`));
  if (!repos.length) {
    box.append(el("p", "empty", "No similar repositories found."));
    return box;
  }
  const ul = el("ul", "repos");
  repos.forEach((r) => {
    const li = el("li");
    li.append(safeLink(r.url, r.name), el("span", "meta", ` ★ ${r.stars}`));
    if (r.description) li.append(el("div", "meta", r.description));
    ul.append(li);
  });
  box.append(ul);
  return box;
}

function renderReport(rep) {
  const box = card("", "report");
  const head = el("div", "review-head");
  const text = el("div");
  text.append(el("p", "persona", "Final report"), el("p", "verdict", rep.summary));
  head.append(scoreStamp(rep.overall_score), text);
  box.append(
    head,
    section("Top strengths", rep.top_strengths, "strengths"),
    section("Top risks", rep.top_risks, "weaknesses"),
    section("Make it unique", rep.make_it_unique)
  );
  if (rep.similar_projects?.length) {
    const div = el("div");
    div.append(el("h3", "", "Closest existing projects"));
    const ul = el("ul");
    rep.similar_projects.forEach((p) => {
      const li = el("li");
      li.append(safeLink(p.url, p.name), document.createTextNode(` – ${p.why_similar}`));
      ul.append(li);
    });
    div.append(ul);
    box.append(div);
  }
  return box;
}

// Shows a full saved check (used for "Past checks").
function renderSaved(entry) {
  output.replaceChildren();
  const info = card("Submission");
  info.append(
    el("p", "hint", new Date(entry.createdAt).toLocaleString()),
    el("h3", "", "Problem"), el("p", "", entry.submission.problem),
    el("h3", "", "Idea"), el("p", "", entry.submission.idea)
  );
  const reviews = card("Panel reviews");
  entry.reviews.forEach((r) => reviews.append(renderReview(r)));
  output.append(info, renderReport(entry.report), renderResearch({ repos: entry.research }), reviews);
}

// ---------- Live progress ----------

// Creates the progress card and returns functions to update it.
function progressTracker() {
  const box = card("Progress");
  const steps = el("ul", "steps");
  box.append(steps);
  output.append(box);
  let current = null;
  return {
    add(message, warn) {
      if (current) current.className = "done";
      current = el("li", warn ? "warn" : "active", message);
      steps.append(current);
      if (warn) current = null;
    },
    finish() {
      if (current) current.className = "done";
      current = null;
    },
  };
}

// Read an SSE stream from fetch(): split on blank lines, parse event/data lines.
async function readEvents(res, onEvent) {
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let split;
    while ((split = buffer.indexOf("\n\n")) !== -1) {
      const raw = buffer.slice(0, split);
      buffer = buffer.slice(split + 2);
      let event = "message";
      let data = "";
      for (const line of raw.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (data) onEvent(event, JSON.parse(data));
    }
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  btn.disabled = true;
  btn.textContent = "Judging…";
  output.replaceChildren();

  const progress = progressTracker();
  const reviews = card("Panel reviews");
  let reviewsShown = false;

  try {
    const res = await fetch("/api/check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        problem: document.getElementById("problem").value,
        idea: document.getElementById("idea").value,
        skills: document.getElementById("skills").value,
        duration: document.getElementById("duration").value,
      }),
    });
    // Validation errors come back as normal JSON, not a stream.
    if (!res.ok) throw new Error((await res.json()).error || `Request failed (${res.status})`);

    await readEvents(res, (event, data) => {
      if (event === "status") progress.add(data.message, data.warning);
      else if (event === "research") output.append(renderResearch(data));
      else if (event === "review") {
        if (!reviewsShown) { output.append(reviews); reviewsShown = true; }
        reviews.append(renderReview(data));
      } else if (event === "report") output.insertBefore(renderReport(data), output.children[1] || null);
      else if (event === "error") { progress.finish(); showError(data.message); }
      else if (event === "done") { progress.add("Done"); progress.finish(); loadPast(); }
    });
  } catch (err) {
    progress.finish();
    showError(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = "Check my idea";
  }
});

// ---------- Past checks ----------

async function loadPast() {
  try {
    const res = await fetch("/api/reports");
    const items = await res.json();
    pastList.replaceChildren();
    if (!items.length) {
      pastList.append(el("li", "empty", "No saved checks yet."));
      return;
    }
    items.forEach((item) => {
      const li = el("li");
      const b = el("button", "", `${item.score}/10 · ${item.idea}`);
      b.type = "button";
      b.append(el("span", "meta", new Date(item.createdAt).toLocaleString()));
      b.addEventListener("click", () => openPast(item.id));
      li.append(b);
      pastList.append(li);
    });
  } catch {
    pastList.replaceChildren(el("li", "error", "Couldn't load past checks."));
  }
}

async function openPast(id) {
  try {
    const res = await fetch(`/api/reports/${encodeURIComponent(id)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    renderSaved(data);
  } catch (err) {
    output.replaceChildren();
    showError(err.message);
  }
}

loadPast();
