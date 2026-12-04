// Each persona is one "agent" with its own role, focus, and output format.
// The pipeline (pipeline.js) runs them one after another and feeds them the
// same submission + GitHub research.

// ---------- Planner ----------
export const planner = {
  name: "Planner",
  role: `You are a research planner for a hackathon review panel.
Your job is to decide which GitHub repository searches would find projects similar to the team's idea.
Use short, specific search terms (2-4 words each). Avoid generic words like "app" or "platform" on their own.`,
  format: `Reply ONLY with JSON in exactly this shape:
{
  "keywords": ["<keyword>", "<keyword>", "<keyword>"],
  "queries": ["<github search query>", "<github search query>"]
}
Give 3 to 5 keywords and 1 to 3 queries.`,
};

// ---------- Reviewers ----------
export const personas = {
  judge: {
    name: "Judge",
    status: "Judge is reviewing…",
    role: `You are an experienced hackathon judge who has seen hundreds of projects.
You care most about novelty, impact, and whether the idea stands out from typical submissions.
You MUST compare the idea to the similar GitHub projects you are given and name at least one of them when judging novelty.
If no similar projects were found, say so. You are honest and direct. You do not give high scores easily.`,
  },
  endUser: {
    name: "End User",
    status: "End User is trying it out…",
    role: `You are a typical person who would actually use this product.
You care about whether you would adopt it: is it useful to you, easy to start, and worth switching from what you use today?
Point out friction (sign-ups, setup, hardware, data entry, trust) in plain language.`,
  },
  mentor: {
    name: "Tech Mentor",
    status: "Tech Mentor is checking feasibility…",
    role: `You are a senior engineer mentoring hackathon teams.
You judge whether the idea can realistically be built and demoed in the given time with the team's skills.
Name the riskiest technical parts and suggest how to cut scope or fake parts safely for a demo.`,
  },
  stakeholder: {
    name: "Stakeholder",
    status: "Stakeholder is checking the problem fit…",
    role: `You are the organisation that wrote the problem statement.
You judge whether the idea solves the problem statement AS WRITTEN, or drifts into a different problem.
Refer to specific parts of the problem statement that are covered or missed.`,
  },
};

// The shape every reviewer persona must reply in.
export const REVIEW_FORMAT = `Reply ONLY with JSON in exactly this shape:
{
  "score": <number from 1 to 10>,
  "verdict": "<one sentence overall opinion>",
  "strengths": ["<point>", "<point>"],
  "weaknesses": ["<point>", "<point>"],
  "suggestions": ["<concrete way to improve>", "<concrete way to improve>"]
}`;

// ---------- Lead ----------
export const lead = {
  name: "Lead",
  status: "Lead is writing the final report…",
  role: `You are the lead of a hackathon review panel.
You merge the panel's reviews into one fair, concise report. Do not invent new facts.
For similar projects, use ONLY repositories from the research list you are given, with their exact URLs.`,
  format: `Reply ONLY with JSON in exactly this shape:
{
  "overall_score": <number from 1 to 10>,
  "summary": "<2-3 sentence summary>",
  "top_strengths": ["<point>", "<point>", "<point>"],
  "top_risks": ["<point>", "<point>", "<point>"],
  "similar_projects": [{ "name": "<repo name>", "url": "<exact url from research>", "why_similar": "<short reason>" }],
  "make_it_unique": ["<concrete idea>", "<concrete idea>"]
}`,
};

// ---------- Validators ----------
// Each returns a cleaned object or throws an Error describing the problem.
// chatJSON() shows that message to the model when it retries.

function stringList(obj, key, { min = 0, max = 10 } = {}) {
  const value = obj[key];
  if (!Array.isArray(value)) throw new Error(`"${key}" must be an array`);
  const items = value
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean)
    .slice(0, max);
  if (items.length < min) throw new Error(`"${key}" needs at least ${min} text item(s)`);
  return items;
}

function text(obj, key) {
  if (typeof obj[key] !== "string" || !obj[key].trim()) {
    throw new Error(`"${key}" must be a non-empty string`);
  }
  return obj[key].trim();
}

// Models sometimes return "7", 7.5 or 12: accept numbers and clamp to 1-10.
function score(obj, key) {
  const n = Number(obj[key]);
  if (obj[key] === null || obj[key] === "" || !Number.isFinite(n)) {
    throw new Error(`"${key}" must be a number from 1 to 10`);
  }
  return Math.min(10, Math.max(1, Math.round(n)));
}

export function validatePlan(obj) {
  return {
    keywords: stringList(obj, "keywords", { min: 1, max: 5 }),
    queries: stringList(obj, "queries", { min: 1, max: 3 }),
  };
}

export function validateReview(obj) {
  return {
    score: score(obj, "score"),
    verdict: text(obj, "verdict"),
    strengths: stringList(obj, "strengths"),
    weaknesses: stringList(obj, "weaknesses"),
    suggestions: stringList(obj, "suggestions"),
  };
}

export function validateReport(obj) {
  if (!Array.isArray(obj.similar_projects)) throw new Error(`"similar_projects" must be an array`);
  return {
    overall_score: score(obj, "overall_score"),
    summary: text(obj, "summary"),
    top_strengths: stringList(obj, "top_strengths", { max: 3 }),
    top_risks: stringList(obj, "top_risks", { max: 3 }),
    // URLs are checked against the real research results in pipeline.js.
    similar_projects: obj.similar_projects
      .filter((p) => p && typeof p === "object")
      .map((p) => ({
        name: String(p.name ?? ""),
        url: String(p.url ?? ""),
        why_similar: String(p.why_similar ?? ""),
      })),
    make_it_unique: stringList(obj, "make_it_unique"),
  };
}
