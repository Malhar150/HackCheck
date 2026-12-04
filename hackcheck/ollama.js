// Small client for the local Ollama server.
// Every agent in HackCheck talks to the model through chatJSON(), so JSON
// parsing, the single retry, and friendly error messages live in one place.

// Accepts either the base URL or the full /api/chat URL.
const OLLAMA_URL = (process.env.OLLAMA_URL || "http://localhost:11434")
  .replace(/\/+$/, "")
  .replace(/\/api\/chat$/, "");
export const MODEL = process.env.MODEL || "qwen2.5:7b";

// An error that is safe to show to the user, with the HTTP status to send.
export class AppError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.status = status;
  }
}

// Send one chat request to Ollama and return the raw text of the reply.
async function chat(messages, signal) {
  let res;
  try {
    res = await fetch(`${OLLAMA_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        stream: false,
        format: "json", // ask Ollama to constrain the output to JSON
        options: { temperature: 0.4 },
        messages,
      }),
      signal, // lets the pipeline cancel if the browser disconnects
    });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    // fetch() itself throws when nothing is listening on the port.
    // (When "localhost" resolves to both IPv4 and IPv6 the code can sit inside an AggregateError.)
    const code = err.cause?.code || err.cause?.errors?.[0]?.code;
    if (code === "ECONNREFUSED") {
      throw new AppError(
        "Can't reach Ollama. Open the Ollama app (or run `ollama serve`) and try again.",
        503
      );
    }
    throw err;
  }

  if (!res.ok) {
    const body = await res.text();
    // Ollama answers 404 "model ... not found" when the model isn't downloaded.
    if (res.status === 404 && /not found/i.test(body)) {
      throw new AppError(
        `The model "${MODEL}" isn't downloaded yet. Run: ollama pull ${MODEL}`,
        503
      );
    }
    throw new AppError(`Ollama returned an error (${res.status}): ${body}`, 502);
  }

  const data = await res.json();
  return data.message?.content ?? "";
}

/**
 * Ask the model for JSON and check its shape.
 *
 * @param {object} opts
 * @param {string} opts.system   - the agent's role (system prompt)
 * @param {string} opts.user     - the task for this call
 * @param {(obj: any) => any} opts.validate - returns a cleaned object, or throws if the shape is wrong
 * @param {string} opts.label    - agent name, used in error messages
 * @param {AbortSignal} [opts.signal] - cancels the request when aborted
 *
 * If the reply isn't valid JSON or fails validation, we retry once and tell
 * the model what went wrong. A second failure becomes a clear AppError.
 */
export async function chatJSON({ system, user, validate, label, signal }) {
  const messages = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];

  let lastProblem = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const text = await chat(messages, signal);
    try {
      return validate(JSON.parse(text));
    } catch (err) {
      lastProblem = err instanceof SyntaxError ? "the reply was not valid JSON" : err.message;
      console.warn(`[${label}] attempt ${attempt} failed: ${lastProblem}`);

      // Show the model its bad answer and ask it to fix it on the next try.
      messages.push(
        { role: "assistant", content: text },
        {
          role: "user",
          content: `That reply was rejected because ${lastProblem}. Reply again with ONLY the JSON in the exact shape requested.`,
        }
      );
    }
  }

  throw new AppError(
    `The ${label} gave an unusable answer twice (${lastProblem}). Try again, or use a larger model.`,
    502
  );
}
