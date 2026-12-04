# HackCheck

A multi-agent AI panel that pre-judges your hackathon idea before the real judges see it.

You paste the problem statement and your idea. A Planner agent searches GitHub for similar projects, four reviewer personas (Judge, End User, Tech Mentor, Stakeholder) score the idea, and a Lead agent merges everything into one final report. The model runs locally through [Ollama](https://ollama.com), so there are no paid APIs. The only online service is the GitHub search API.

**Live demo:** <https://hackcheck-pink.vercel.app>

> **Note:** The live demo shows the interface only. Running a check needs a local Ollama server, which Vercel can't reach, so a check there stops with "Can't reach Ollama". Saving past checks also needs a writable disk, which Vercel doesn't provide. To run real checks, set it up locally ([Setup](#setup-windows-powershell)).

![HackCheck final report](docs/03-results.png)

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Sample input and output](#sample-input-and-output)
- [Architecture](#architecture)
- [Setup](#setup-windows-powershell)
- [Configuration](#configuration)
- [Project structure](#project-structure)
- [Troubleshooting](#troubleshooting)

## Features

- **Planner agent:** reads your problem statement and idea, then decides which GitHub searches to run.
- **Research tool:** searches GitHub repositories, removes duplicates and keeps the 8 most-starred matches.
- **Four reviewer personas**, each scoring the idea from 1 to 10 with strengths, weaknesses and suggestions:
  - **Judge:** novelty and impact, compared with the similar projects that were found
  - **End User:** would people actually adopt it, and where is the friction?
  - **Tech Mentor:** can your team build it in the time you have, and which parts are risky?
  - **Stakeholder:** does it solve the problem statement as written, or drift away from it?
- **Lead agent:** merges everything into a final report with an overall score, top strengths and risks, the closest existing projects, and ideas to make yours unique.
- **Live progress:** streamed with Server-Sent Events. Each review card appears as soon as it's ready.
- **Past checks:** saved locally and can be reopened.
- **Validated JSON output:** every model answer is checked, and retried once if it has the wrong shape.
- **No invented links:** a similar-project URL is kept only if it came from the real GitHub search.
- **Safe rendering:** model text is shown with `textContent` only, never `innerHTML`.

## Screenshots

> These screenshots come from a test run where the model replies were mocked. The GitHub search results are real. Your scores and wording will differ.

**1. Describe your idea**

![The input form](docs/01-form.png)

**2. Watch the panel work.** Progress streams in live, and the GitHub research appears first.

![Live progress and GitHub research](docs/02-progress.png)

**3. Read the final report and every persona's review**

![Final report, similar projects and panel reviews](docs/03-results.png)

**4. Reopen past checks**

![Past checks list](docs/04-past-checks.png)

## Sample input and output

### Input

| Field             | Value |
| ----------------- | ----- |
| Problem statement | Students miss classes and deadlines because their schedules are scattered across paper timetables, notice boards and group chats. Build a tool that helps students keep track of their academic schedule. |
| Your idea         | An app for college students that scans a photo of a handwritten timetable, turns it into a Google Calendar, and sends reminders 15 minutes before each class. Built with React Native and an OCR API. |
| Team skills       | React Native, JavaScript, Firebase |
| Hackathon length  | 24 hours |

### Output

> **Illustrative example.** This was written by hand to show the shape of a report. It is not a real model run. The structure matches what the Lead agent returns, but real scores, text and similar projects depend on the model and on live GitHub results.

The Lead agent returns this JSON, which the app renders as the final report card:

```json
{
  "overall_score": 7,
  "summary": "A practical idea with a clear demo moment: photo in, calendar out. Calendar and reminder apps are common, so the handwritten-timetable OCR is what sets it apart, and it is also the riskiest part to build in 24 hours.",
  "top_strengths": [
    "Solves a real, everyday student problem",
    "Strong demo: snap a photo and watch the calendar fill in",
    "Uses Google Calendar for reminders instead of building a notification system"
  ],
  "top_risks": [
    "OCR on messy handwriting may be unreliable during a live demo",
    "Google OAuth and Calendar API setup can eat hours",
    "Only covers classes, not the deadlines and notices named in the problem statement"
  ],
  "similar_projects": [
    {
      "name": "example-user/timetable-to-calendar",
      "url": "https://github.com/example-user/timetable-to-calendar",
      "why_similar": "Converts a class timetable into calendar events"
    }
  ],
  "make_it_unique": [
    "Let students fix misread cells in an editable grid before syncing",
    "Add deadlines from a photo of an assignment sheet, not just class times"
  ]
}
```

Each persona also returns its own review. For example, an illustrative Tech Mentor card:

```json
{
  "score": 6,
  "verdict": "Buildable in 24 hours if you narrow the OCR to printed or neat tables and keep a manual-edit fallback.",
  "strengths": ["The team already knows React Native and Firebase", "Calendar reminders come free from Google"],
  "weaknesses": ["Handwriting OCR accuracy is hard to control", "OAuth consent screens slow down testing"],
  "suggestions": ["Prepare two or three test timetable photos for the demo", "Build the editable grid first so the demo works even if OCR misses cells"]
}
```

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

**Tech stack:** Node.js 24 (ES modules), Express, Ollama (`qwen2.5:7b` by default), plain HTML, CSS and JavaScript with no build step.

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
4. Clone the repo and install dependencies:
   ```powershell
   git clone https://github.com/Malhar150/HackCheck.git
   cd HackCheck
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

On macOS or Linux, the steps are the same, except that you use `cp .env.example .env` in step 5.

## Configuration

All settings go in `.env`, which is loaded with Node's built-in `process.loadEnvFile()`.

| Variable       | Default                  | What it does                                               |
| -------------- | ------------------------ | ---------------------------------------------------------- |
| `MODEL`        | `qwen2.5:7b`             | Ollama model used by every agent                           |
| `GITHUB_TOKEN` | _(empty)_                | Optional GitHub token that raises the search rate limit    |
| `PORT`         | `3000`                   | Port the web server listens on                             |
| `OLLAMA_URL`   | `http://localhost:11434` | Where Ollama is running (base URL or full `/api/chat` URL) |

Without a token, GitHub allows about 10 searches a minute. If the limit is reached, the check continues without research and shows a warning.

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
├── docs/           # Screenshots used in this README
├── .env.example
└── package.json
```

## Troubleshooting

- **"Can't reach Ollama":** open the Ollama app or run `ollama serve`. On the live demo, this is expected, because there is no Ollama server there.
- **"The model ... isn't downloaded yet":** run `ollama pull qwen2.5:7b`, or pull the model you set in `MODEL`.
- **"gave an unusable answer twice":** the model returned broken JSON twice. Try again, or use a larger model.
- **"GitHub search rate limit reached":** wait a minute, or add a `GITHUB_TOKEN` to `.env`.
