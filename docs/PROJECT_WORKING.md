# Apex: how it works

Apex is a desktop app that runs a **team of AI coding agents** on your project. You talk to one lead agent, the **Legend**. It splits your request into tasks and hands them to worker agents, the **Anchors**. They build in parallel, and you watch it all happen live: who is doing what, what it costs, and what changed.

> One line: *Claude Code, Codex and Gemini CLI are single developers. Apex is the team lead and the office they work in.*

---

## 1. How it works

### The cast

| Role | What it does |
|---|---|
| **You** | Say what you want, in plain words. Approve, steer or stop at any time. |
| **Legend** (orchestrator) | Reads your request, writes a plan, splits it into tasks with clear ownership, starts Anchors, checks their work, and reports back. |
| **Anchors** (workers) | Each one is a real agent CLI (Claude Code, Codex, …) in its own terminal, with its own model, role and files. They build, test and report back. |

### One request, end to end

```
 You ──► Legend ──► plan (cards on a board, one owner each)
                │
                ├──► Anchor "core"  ── builds the data layer ──┐
                ├──► Anchor "ui"    ── builds the screens   ───┼──► results back to the Legend
                └──► Anchor "tests" ── checks it all works  ───┘
                                                                │
 You ◄── Legend checks the work and reports ◄───────────────────┘
```

1. **Ask.** You type to the Legend, in the composer or with ⌘K.
2. **Plan.** The Legend writes a plan. Each task gets an owner and the files it owns, so two Anchors never edit the same file.
3. **Run in parallel.** Each Anchor is spawned as a real CLI process in its own pseudo-terminal (node-pty). Independent tasks run at the same time.
4. **Coordinate.** Agents talk through an on-disk **hive**: inboxes, outboxes, a task board and shared memory. A router delivers messages and wakes idle agents when new mail arrives.
5. **Report.** When an Anchor finishes, a real "done" signal reaches the Legend. The Legend checks the work and tells you what happened.
6. **Watch and steer.** Every agent is visible live. You can message any Anchor directly, pause it, or stop it.

### What you see

| View | What it shows |
|---|---|
| **Flow** | Live org chart: You → Legend → Anchors. A wire lights up while work moves along it. |
| **Cards** | Each agent's status, task and model at a glance. |
| **Plan** | The Legend's plan as a checklist, with who reported back and when. |
| **History** | Every agent the run used, the task it was given, and how long it took. |
| **Preview** | Your running app. Click any element, say what to change, and the request goes to the Anchor that wrote that file. |
| **Chat / Terminal / Traces** | Each agent's conversation as a clean chat, its raw terminal, and a cost and tool-call timeline. |
| **⌘K palette** | Jump to any agent, file or view, or send a message (`@core fix the header`). |

### Safety and control

- **Cost circuit breaker.** Watches spend and runaway loops. It can steer, constrain or stop an agent.
- **Human-in-the-loop.** Agents that need a decision raise "needs you", and the question appears in the Legend's *Ask me* tab.
- **File ownership.** Each task names the files it owns, so parallel agents do not overwrite each other.
- **Sandboxed file access.** The UI's file and git bridges are confined to the project folder.
- **Session ledger.** Every session an agent has used is remembered, so chat history, costs and plans survive restarts.

---

## 2. Tech stack

| Layer | Technology |
|---|---|
| Desktop shell | **Electron** with **electron-vite**, **electron-builder** and auto-update |
| UI | **React 18** + **TypeScript**, **Zustand** state, a custom design-token system with light and dark themes |
| Terminals | **node-pty** (one pseudo-terminal per agent) + **xterm.js** (WebGL renderer) |
| Live scene | **Pixi.js** (animated office floor), SVG (Flow graph and mascots) |
| Editor | **Monaco** and **CodeMirror** (built-in IDE, diff and git panes) |
| Storage | **SQLite** (better-sqlite3) for history and a durable cost ledger, plus JSON/JSONL files for the hive |
| Agent runtimes | **Claude Code, OpenAI Codex, Gemini CLI, Antigravity, OpenCode, Crush, Qwen Code, Pi**. Any model, including free and local ones through OpenCode |
| Telemetry | Real token counts read from agent transcripts; OpenTelemetry collector; per-model pricing |
| Voice | OpenAI Realtime (talk to the Legend), Groq |
| Integrations | GitHub (issues, CI via `gh`), Slack triggers, webhooks, public preview tunnels |
| i18n | i18next: English, Simplified Chinese, Arabic (RTL) |
| Tests | Node test runner, 110 test files and 856 passing tests |

### Architecture in one picture

```
┌──────────────────────── Electron renderer (React) ────────────────────────┐
│  Flow · Cards · Plan · History · Preview · Chat · Terminal · Traces · ⌘K   │
└───────────────────────────────▲───────────────────────────────────────────┘
                                │ typed IPC bridge (window.apex)
┌───────────────────────────────┴───────────────────────────────────────────┐
│ Electron main (Node)                                                      │
│  PTY manager ─ hive router ─ hook server ─ cost breaker ─ telemetry ─ SQLite │
└───────▲───────────────────────▲───────────────────────────▲───────────────┘
        │ stdin/stdout          │ lifecycle hooks (HTTP)    │ transcripts (JSONL)
   ┌────┴─────┐  ┌────────┐  ┌──┴──────┐  ┌──────────┐
   │ claude   │  │ codex  │  │ gemini  │  │ opencode │  … one process per agent
   └──────────┘  └────────┘  └─────────┘  └──────────┘
```

**Design choice that matters:** Apex does not re-implement an agent. It drives the real CLIs developers already trust, and adds the parts they lack: coordination, visibility and control.

---

## 3. Metrics

### Codebase (measured)

| Metric | Value |
|---|---|
| TypeScript source | ~70,000 lines in 246 files |
| Main-process modules | 60 |
| UI components | 69 |
| Automated tests | 856 passing (110 test files) |
| Agent CLIs supported | 8 |
| UI languages | 3 (incl. right-to-left) |

### A real run (measured)

Task: *"Build a Task Board kanban app with Vite + React + TypeScript"*, Legend plus two Anchors on Claude Sonnet.

| Metric | Value |
|---|---|
| Anchors spawned | 2 (`core`: data and state; `ui`: screens), in parallel |
| Agent time | core 1m 29s, ui 31s (1m 59s total) |
| Plan | 3 of 3 steps done, verified by the Legend |
| Total cost | $4.07 for the whole run (3.9M tokens; for `ui`, 875K of 1.1M tokens came from the prompt cache) |
| Follow-up | Point-and-edit "make *Add task* pink": routed to `ui`, done in 3 commands |

### What Apex tracks for every run

Time to done · acceptance checks passed · tokens in/out/cached · cost per agent and per run · files and lines changed · rework (tasks sent back) · tool calls with real durations.

### Benchmark plan

A head-to-head harness is in the repo (`docs/benchmarks/`, `tools/score.py`): 4 problem statements × single agent vs Apex × 4 trials = 32 runs, scored on time, acceptance tests and tokens.
*The tables in `METRICS.md` are synthetic placeholders and must not be quoted until the real runs replace them.* The hypothesis to test: about 2× faster wall-clock on multi-part apps, equal or better acceptance, at about 1.5–2× the tokens.

---

## 4. Differentiators

| | Single-agent CLIs (Claude Code, Codex, Cursor) | Agent frameworks (CrewAI, AutoGen, LangGraph) | **Apex** |
|---|---|---|---|
| Agents in parallel on one project | No | Yes, in code | **Yes, in a UI** |
| Uses the real, trusted coding agents | Yes (one) | No (own loop) | **Yes, 8 of them, mixed freely** |
| See every agent live | One terminal | Logs | **Flow, cards, chat, traces** |
| Cost per agent, live, with a breaker | Partial | No | **Yes** |
| Talk to any worker directly | n/a | No | **Yes** |
| Click the running app to request a change | No | No | **Yes, routed to the file's owner** |
| Needs code to set up | No | Yes | **No** |
| Vendor lock-in | One vendor | Framework | **None: any model, local too** |

The short version:

1. **Orchestrates the real agents.** Not another agent loop: a manager for the ones you already use.
2. **Parallel without collisions.** File ownership per task, so Anchors don't fight over the same file.
3. **Glass box, not black box.** Live flow, clean per-agent chat, real token costs, tool traces.
4. **Click-to-change.** Point at the running app, say what to change, and the right agent gets it.
5. **Any model, any vendor.** Expensive model for the Legend, cheap or free models for Anchors, local models for private code.

---

## 5. Business

### Problem

AI coding agents are now good enough to build real features, but **one agent works one step at a time**. Running several by hand means juggling terminals, copy-pasting context, losing track of cost, and agents overwriting each other's files.

### Who it's for

| Segment | Pain Apex removes |
|---|---|
| **Solo developers and indie hackers** | Ship a whole feature (API + UI + tests) in one ask, not five sessions |
| **Small product teams and agencies** | Parallel prototypes; non-engineers can request changes by clicking the preview |
| **Engineering leads** | Visibility and cost control over AI agent usage |
| **Educators and hackathons** | See how a team of agents plans and splits work, live |

### Market

- AI coding assistants are one of the fastest-adopted developer tool categories. Millions of developers already pay for Claude Code, Codex, Cursor or Copilot.
- Every one of those users is a potential Apex user: Apex **sits on top of** those subscriptions instead of competing with them.
- The trend is toward many agents working at once. The missing layer is **orchestration + observability**. That is Apex.

### Business model

| Tier | Price idea | What's in it |
|---|---|---|
| **Community** | Free, open source | Desktop app, all agent CLIs, local everything. Users bring their own model keys/subscriptions. |
| **Pro** | ~$15–20 / user / month | Saved team templates, longer history, advanced cost budgets, premium preview tunnels |
| **Team** | ~$40 / user / month | Shared hives, roles and permissions, central budgets, audit log, SSO |
| **Apex Cloud** (later) | Usage-based | Hosted Legend + managed Anchors in cloud sandboxes; trigger from GitHub/Slack |

Apex does not resell tokens, so gross margins stay software-like. Users pay model vendors directly.

### Go-to-market

1. **Open source first.** GitHub, Product Hunt, Hacker News, dev.to write-ups, demo videos of the Flow view.
2. **Content.** Head-to-head benchmark posts (single agent vs team) once the real runs are in.
3. **Communities.** Hackathons and student programs, where watching agents collaborate is a strong demo.
4. **Bottom-up into teams.** Individual developers adopt it, then teams upgrade for shared hives and budgets.

### Roadmap

| Next | |
|---|---|
| Now | Point-and-edit preview, per-agent chat, cost breaker, ⌘K palette, 8 agent CLIs |
| Next | Real benchmark results published · reusable team templates · Windows polish |
| Later | Shared team hives · Apex Cloud (hosted agents, GitHub/Slack triggers) · plugin marketplace for Anchor roles |

### Risks and answers

| Risk | Answer |
|---|---|
| Agent vendors add their own multi-agent mode | Apex is vendor-neutral and mixes them; a single vendor's mode won't orchestrate its rivals |
| Token cost of many agents | Cheap or free models for Anchors, prompt caching, live budgets and a circuit breaker |
| Agents conflicting | Per-task file ownership and a Legend that verifies before reporting |
