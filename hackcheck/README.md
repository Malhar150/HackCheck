# HackCheck

A multi-agent AI panel that pre-judges your hackathon idea before the real judges see it. Everything runs locally on your machine through [Ollama](https://ollama.com). The only online service it uses is the GitHub search API, which finds existing projects similar to your idea.

![Screenshot of HackCheck](docs/screenshot.png)
<!-- TODO: add a screenshot at docs/screenshot.png -->

## Features

- **Planner agent** reads your problem statement and idea and decides which GitHub searches to run.
- **Research tool** searches GitHub repositories, removes duplicates and keeps the 8 most-starred matches.
- **Four reviewer personas**, each scoring the idea from 1 to 10 with strengths, weaknesses and suggestions:
  - **Judge**: novelty and impact, compared against the similar projects that were found
  - **End User**: would people actually adopt it, and where is the friction?
  - **Tech Mentor**: can your team build it in the time you have, and which parts are risky?
  - **Stakeholder**: does it solve the problem statement as written, or drift away from it?
- **Lead agent** merges everything into a final report: overall score, top strengths and risks, closest existing projects and ideas to make yours unique.
- **Live progress** streamed with Server-Sent Events. Each review card appears as soon as it is ready.
- **Past checks** are saved locally and can be reopened.
- Validated JSON output: every model answer is checked and retried once if it has the wrong shape.
- No invented links: similar-project URLs are only kept if they came from the real GitHub search.

## Architecture

```mermaid
flowchart LR
    UI[Browser<br/>public/app.js] -- POST /api/check --> S[server.js]
    S -- SSE events --> UI
    S --> P[pipeline.js]
    P --> PL[Planner agent]
    PL --> T[tools.js<br/>GitHub search]
    T --> R1[Judge]
    R1 --> R2[End User]
    R2 --> R3[Tech Mentor]
    R3 --> R4[Stakeholder]
    R4 --> L[Lead agent]
    PL & R1 & R2 & R3 & R4 & L -. chatJSON .-> O[(Ollama<br/>qwen2.5:7b)]
    L --> ST[storage.js<br/>data/reports.json]
```

The model calls run one after another, never in parallel, so the app works on a 16 GB laptop.

## Setup (Windows PowerShell)

1. Install **Node.js 24** from <https://nodejs.org>, or run:
   ```powershell
   winget install OpenJS.NodeJS
   node --version   # should print v24.x
   ```
2. Install **Ollama** from <https://ollama.com/download> and start it.
3. Download the model:
   ```powershell
   ollama pull qwen2.5:7b
   ```
4. Install dependencies, in the project folder:
   ```powershell
   npm install
   ```
5. Create your config file:
   ```powershell
   Copy-Item .env.example .env
   ```
   Optionally, add a GitHub token (no scopes needed) to `.env` for a higher search limit.
6. Start the app:
   ```powershell
   npm start
   ```
7. Open <http://localhost:3000>.

## Configuration

All settings go in `.env`, which is loaded with Node's built-in `process.loadEnvFile()`.

| Variable       | Default                  | What it does                                                    |
| -------------- | ------------------------ | --------------------------------------------------------------- |
| `MODEL`        | `qwen2.5:7b`             | Ollama model used by every agent                                |
| `GITHUB_TOKEN` | _(empty)_                | Optional GitHub token. Raises the search rate limit             |
| `PORT`         | `3000`                   | Port the web server listens on                                  |
| `OLLAMA_URL`   | `http://localhost:11434` | Where Ollama is running (base URL or full `/api/chat` URL)      |

Without a token, GitHub allows about 10 searches a minute. If the limit is hit, the check continues without research and shows a warning.

## Project structure

```
hackcheck/
├── server.js       # Express routes only (SSE check, past reports)
├── pipeline.js     # Agent pipeline: planner → research → reviewers → lead
├── personas.js     # Agent roles, prompts, output formats and validators
├── ollama.js       # chatJSON(): calls Ollama, validates JSON, retries once
├── tools.js        # GitHub repository search tool
├── storage.js      # Saves and loads past checks in data/reports.json
├── public/
│   ├── index.html
│   ├── style.css
│   └── app.js      # Reads the SSE stream and renders the cards
├── .env.example
└── package.json
```

## Troubleshooting

- **"Can't reach Ollama"**: open the Ollama app or run `ollama serve`.
- **"The model ... isn't downloaded yet"**: run `ollama pull qwen2.5:7b` (or the model you set in `MODEL`).
- **"gave an unusable answer twice"**: the model returned broken JSON twice. Try again, or use a larger model.
