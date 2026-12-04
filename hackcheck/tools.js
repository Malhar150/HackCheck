// Research tool: search GitHub for repositories similar to the idea.
// Uses the public Search API; GITHUB_TOKEN (optional) raises the rate limit.

const GITHUB_API = "https://api.github.com/search/repositories";
const MAX_RESULTS = 8;

// Thrown when GitHub says we've used up our searches for now.
export class RateLimitError extends Error {}

async function searchOnce(query, signal) {
  const url = `${GITHUB_API}?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=10`;
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "hackcheck",
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const res = await fetch(url, { headers, signal });

  if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
    const when = reset ? ` Try again after ${new Date(reset).toLocaleTimeString()}.` : "";
    throw new RateLimitError(
      `GitHub search rate limit reached.${when} Add a GITHUB_TOKEN to .env for a higher limit.`
    );
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(`GitHub returned ${res.status}${body.message ? ` (${body.message})` : ""}.`);
  }

  const data = await res.json();
  return (data.items || []).map((r) => ({
    name: r.full_name,
    description: r.description || "",
    stars: r.stargazers_count || 0,
    url: r.html_url,
  }));
}

/**
 * Run each query, merge results, drop duplicates, keep the top repos by stars.
 * Runs queries one at a time to be gentle on the rate limit.
 */
export async function searchGitHub(queries, signal) {
  const byUrl = new Map();
  for (const q of queries) {
    for (const repo of await searchOnce(q, signal)) byUrl.set(repo.url, repo);
  }
  return [...byUrl.values()].sort((a, b) => b.stars - a.stars).slice(0, MAX_RESULTS);
}
