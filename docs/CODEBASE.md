# Apex — How the Codebase Works
> Branch: `dev/suraj`

A plain-English guide to what the frontend and backend do, and where to find everything.

---

## The big picture

Apex runs as two separate things at once.

**The Electron desktop app** — the thing you open on your Mac. It manages agents (Legend + Anchors), shows their terminals, and lets you send messages. Built in TypeScript with React.

**The backend API server** — a cloud/web layer added in this branch. It handles multi-user sessions, model routing, and the Legend → Anchor orchestration protocol over HTTP. Built in TypeScript with Fastify, backed by Redis and Postgres.

Think of it this way: the Electron app is the local cockpit; the backend is a deployable server that can coordinate many users at once.

---

## What this branch changes from main

This branch strips the app down to its core orchestration loop and adds a full API backend.

**Removed from the Electron app:**
- Voice / realtime features (microphone, Free Flow, Groq key UI)
- IDE panel (code editor sidebar)
- Memory graph panel
- Updates badge and toast
- Git sidebar tab
- Settings: Voice section, Memory section, hero card

**Added:**
- `backend/` — entire new Fastify API server (see Part 2)
- `src/scene/ApexWorkspace.tsx` — clean React dashboard as the primary floor view
- `src/shared/taskFlow.ts` — task state machine shared between main and renderer
- `src/main/mantle.ts` — provider capability negotiation layer
- `src/main/taskBus.ts` — polls `hive/tasks.json` and unblocks dependent tasks

**UI redesign:**
- Palette shifted from zinc to warm slate; brand from indigo to violet-700
- Fonts: Barlow (UI), Rajdhani (display), IBM Plex Mono (code)
- Titlebar: live agent count pill, auto/manual mode pill, 44px height

---

## Part 1 — The Electron app (`src/`)

The app splits into three layers that run in separate OS processes.

### `src/main/` — the Node.js process

The only part of the app that can touch your filesystem, spawn terminals, and make system calls.

| File | What it does |
|---|---|
| `index.ts` | All IPC handlers. Every click or store update in the UI ends up here. The complete main↔renderer contract. |
| `hive.ts` | Multi-agent coordination on disk. Manages `hive/agents/<id>/inbox`, `outbox`, `memory.md`, the shared `board.md`, task ledger, and git history. Routes messages between agents. |
| `pty.ts` | Spawns real terminal processes (`claude`, `codex`, etc.) via `node-pty`. Every agent card on the floor is backed by a PTY here. |
| `hooks.ts` | Hook server. Listens on a Unix socket for `PreToolUse`, `PostToolUse`, `Stop`, etc. events from agents and drives avatar state in the renderer. |
| `config.ts` | Reads/writes `harness-config.json`. Also manages home-folder lifecycle (`ensureHarnessHome`, `changeHome`). |
| `workerLaunch.ts` | Translates the god agent's spawn requests into `(executable, argv)` for node-pty. Handles provider-specific auto-mode flags. |
| `roster.ts` | Reads/writes `roster.json` — the persistent list of agents (active, archived, restorable). |
| `taskBus.ts` | Watches `hive/tasks.json` and unblocks tasks whose dependencies have finished. **New in this branch.** |
| `mantle.ts` | Negotiates which capabilities (tools, providers) are available for a given agent. **New in this branch.** |

### `src/preload/` — the bridge

A tiny script injected between main and renderer. It exposes a typed `window.apex` object so the renderer can call main-process functions without direct Node.js access.

### `src/renderer/src/` — the React UI

Everything you see in the Electron window.

#### Store

**`store/store.ts`** — the single source of truth. Uses Zustand. Holds the agent list, selection, message queues, and theme state. Persists to both `localStorage` and `roster.json` on disk.

**`store/rosterSource.ts`** — decides where to load agents from at boot. Uses `roster.json` if it exists for the current folder, falls back to `localStorage` if it was last written for the same folder, or starts empty for a fresh folder. This prevents agents from one workspace bleeding into another.

#### Hooks

**`hooks/useHive.ts`** — the main effects hook. Spawns Legend on boot, drives avatar animations from hook events, handles inbox-wake nudges, and auto-restores workers from the previous session.

**`hooks/useRestoreTeam.ts`** — automatically respawns workers that had live PTYs when the app last closed. Waits 2.5 s after boot so the PTY reconcile runs first.

**`hooks/queueDelivery.ts`** — delivers queued messages to agents one at a time, only when the terminal is idle and the agent is safe to interrupt.

#### Components

The primary view (what fills the center of the screen):

| Component | What it shows |
|---|---|
| `scene/ApexWorkspace.tsx` | **Main floor view.** Fleet summary header, featured Legend card, responsive Anchor grid. Each card shows live status, activity, and progress. **New in this branch.** |
| `scene/office/OfficeFloor.tsx` | The Pixi.js pixel-art 2D map. Avatars walk between stations (file shelf, terminal, web portal). Still used — toggled by the `tvShowOffices` config flag and the forest theme. |

Legend's command center (opens as a full panel when you focus Legend):

| Tab | Component | What it shows |
|---|---|---|
| Terminal | `PtyTerminalView` | Legend's raw terminal output |
| Ask Me | `AskMeTab.tsx` | Human-in-the-loop questions queued by Legend |
| Anchors | `AnchorsTab.tsx` | List of worker agents and their status |

Anchor detail panel (opens on the right when you click any agent):

| Tab | Component | What it shows |
|---|---|---|
| Terminal | `PtyTerminalView` | The agent's raw PTY output |
| Messages | `MessageQueueComposer.tsx` | Queued messages to send when the agent is next idle |
| Traces | `ToolWaterfall.tsx` | Tool-use timeline |

Other key components:

| Component | Purpose |
|---|---|
| `AgentStrip.tsx` | Horizontal row of agent cards at the bottom |
| `AddAgentModal.tsx` | Hire a new Anchor: fills the form, spawns the PTY, creates the hive workspace, adds the card |
| `HivePicker.tsx` | Workspace selector at launch. Always uses `fresh` mode — no data copied from old workspace. Clears localStorage before switching so the new folder boots clean. |
| `SettingsModal.tsx` | App settings. Folder switches offer `move` (carry data) or `fresh` (clean start). Sections: General, Prerequisites, Agents & Models, Autonomy & Budgets, Connections. |
| `OnboardingWizard.tsx` | First-run setup flow |
| `CommandBar.tsx` | The text input at the bottom of the terminal panel for typing into an agent |

---

## Part 2 — The backend server (`backend/`)

Added in this branch. A separate Fastify API server for web/cloud deployments. It doesn't start with the Electron app — deploy it separately.

### Stack

- **Fastify** — HTTP server with JWT auth and rate limiting
- **Drizzle ORM + Postgres** — persistent storage (projects, sessions, model configs)
- **Redis (ioredis + BullMQ)** — session state and job queues
- **BullMQ** — three queues: `anchor` (run a subtask), `merge` (combine results), `context` (compact context)

### How a user message flows through the backend

```
POST /sessions/:id/messages
        │
        ▼
legend-engine/index.ts
  → sends message to LLM (via model-router)
  → gets back a task decomposition
        │
        ▼
Each task → BullMQ "anchor" queue
        │
        ▼
anchor-worker.ts (runs concurrently per task)
  → calls the model or executes a tool
  → writes result back
        │
        ▼
merge-worker.ts
  → calls legend-engine/merge.ts
  → LLM synthesizes final reply from all results
        │
        ▼
SSE stream → browser  (routes/stream.ts)
```

### Key files

| Path | What it does |
|---|---|
| `src/index.ts` | Entry point. Registers plugins (CORS, JWT, rate-limit) and mounts all routes. |
| `src/lib/redis.ts` | Two Redis connections: one for BullMQ, one for session data. |
| `src/lib/db.ts` | Drizzle Postgres client. |
| `src/schema/index.ts` | Drizzle table definitions (projects, sessions, anchors, model configs). |
| `src/routes/auth.ts` | Login, register, JWT refresh. |
| `src/routes/sessions.ts` | Legend session CRUD + message submission. |
| `src/routes/anchors.ts` | Worker agent management. |
| `src/routes/stream.ts` | SSE endpoint that pushes agent output to the browser. |
| `src/routes/workspace.ts` | File operations: local folder, GitHub clone, file upload. |
| `src/services/legend-engine/decompose.ts` | Sends user message to LLM, parses a task graph back. |
| `src/services/legend-engine/graph.ts` | Builds the dependency DAG from the decomposed tasks. |
| `src/services/legend-engine/scheduler.ts` | Decides which tasks are ready to run (all dependencies met). |
| `src/services/legend-engine/merge.ts` | Collects Anchor results and calls the LLM to synthesize the final reply. |
| `src/services/anchor-service/index.ts` | Manages the worker pool: assigns tasks, tracks state, reports completions. |
| `src/services/model-router/index.ts` | Routes LLM calls to the right provider. |
| `src/services/model-router/providers/` | One file per provider: Anthropic, OpenAI, Groq, Bedrock, Ollama, OpenRouter, custom. |
| `src/services/context-service/index.ts` | Tracks token usage per session; truncates context when approaching limits. |
| `src/services/workspace/fs.ts` | Safe file tools for agents: read, write, grep, glob within a sandboxed dir. |
| `src/workers/anchor-worker.ts` | BullMQ worker that drains the `anchor` queue. |
| `src/workers/merge-worker.ts` | BullMQ worker that drains the `merge` queue. |
| `src/workers/context-worker.ts` | BullMQ worker that drains the `context` queue. |

---

## Part 3 — Shared code (`src/shared/`)

Pure TypeScript shared between `main`, `renderer`, and tests. No Electron or React imports — runs anywhere.

| File | What it does |
|---|---|
| `agentProvider.ts` | Full list of agent CLI providers (claude, codex, grok, etc.) and how to build their commands and auto-mode flags |
| `taskLedger.ts` | Safe merge for `tasks.json` — prevents partial writes from silently deleting custom fields the writer didn't know about |
| `taskFlow.ts` | Task state machine: valid status transitions, type guards. **New in this branch.** |
| `hiveNudge.ts` | The exact text typed into an agent's PTY to wake it from an idle prompt |
| `hire.ts` | Hire manifest JSON schema and validator |
| `modelCatalog.json` | Every supported model: context window, pricing, capabilities |
| `providerAutomation.ts` | Provider-specific automation: how to detect terminal readiness, submit commands, trigger compaction |

---

## File structure

```
apex/
├── src/
│   ├── main/                    ← Node.js: PTYs, hive, IPC, file I/O
│   │   ├── index.ts               ← ALL IPC handlers
│   │   ├── hive.ts                ← Multi-agent coordination on disk
│   │   ├── pty.ts                 ← Terminal process management
│   │   ├── hooks.ts               ← Agent lifecycle → avatar state
│   │   ├── config.ts              ← Settings + home folder
│   │   ├── roster.ts              ← Agent list persistence
│   │   ├── taskBus.ts             ← Task dependency unblocking  [new]
│   │   └── mantle.ts              ← Provider capability negotiation  [new]
│   │
│   ├── preload/                 ← window.apex bridge
│   │   └── index.ts
│   │
│   ├── renderer/src/            ← React UI (Chromium)
│   │   ├── App.tsx                ← Root component + top-level effects
│   │   ├── store/
│   │   │   ├── store.ts             ← Zustand store (all UI state)
│   │   │   └── rosterSource.ts      ← Which roster to load at boot
│   │   ├── hooks/
│   │   │   ├── useHive.ts           ← Spawn Legend, hook events, inbox wake
│   │   │   ├── useRestoreTeam.ts    ← Auto-restore workers after restart
│   │   │   └── queueDelivery.ts     ← Safe idle-only message delivery
│   │   ├── components/
│   │   │   ├── AgentStrip.tsx       ← Bottom agent card row
│   │   │   ├── AgentDetailPanel.tsx ← Right sidebar: terminal/messages/traces
│   │   │   ├── CommandCenterPanel.tsx ← Legend panel: terminal/ask-me/anchors
│   │   │   ├── AddAgentModal.tsx    ← Hire an Anchor
│   │   │   ├── HivePicker.tsx       ← Workspace selector (always fresh mode)
│   │   │   └── SettingsModal.tsx    ← 5-section settings (no voice/memory/IDE)
│   │   └── scene/
│   │       ├── ApexWorkspace.tsx    ← Primary floor: fleet + agent cards  [new]
│   │       └── office/              ← Pixel-art 2D map (Pixi.js, forest theme)
│   │
│   └── shared/                  ← Pure TS shared everywhere
│       ├── agentProvider.ts
│       ├── taskLedger.ts
│       ├── taskFlow.ts            ← [new]
│       └── hire.ts
│
├── backend/                     ← Fastify API server  [new in this branch]
│   └── src/
│       ├── index.ts               ← Server entry, plugin registration
│       ├── lib/
│       │   ├── redis.ts             ← BullMQ + session Redis
│       │   └── db.ts                ← Drizzle / Postgres
│       ├── schema/index.ts          ← Table definitions
│       ├── routes/                  ← HTTP endpoints
│       │   ├── auth.ts              ← Login / JWT
│       │   ├── sessions.ts          ← Legend sessions
│       │   ├── anchors.ts           ← Worker agents
│       │   ├── stream.ts            ← SSE output stream
│       │   └── workspace.ts         ← File tools (local / GitHub / upload)
│       ├── services/
│       │   ├── legend-engine/       ← decompose → schedule → merge
│       │   ├── anchor-service/      ← Worker pool
│       │   ├── context-service/     ← Token tracking + truncation
│       │   ├── model-router/        ← Multi-provider LLM routing
│       │   └── workspace/           ← Sandboxed file operations
│       ├── queues/                  ← BullMQ queue definitions
│       └── workers/                 ← BullMQ worker processes
│
├── hive/                        ← Created at runtime in your workspace folder
│   ├── agents/<id>/
│   │   ├── identity.md            ← Who this agent is
│   │   ├── memory.md              ← What it has learned (persists)
│   │   ├── inbox/                 ← Messages waiting for this agent
│   │   └── outbox/                ← Messages it has written for others
│   ├── board.md                   ← Shared plan (Legend is the scribe)
│   ├── tasks.json                 ← Task ledger
│   ├── registry.json              ← Who is on the floor right now
│   └── log.jsonl                  ← Append-only event log
│
└── docs/
    ├── CODEBASE.md                ← This file
    └── scrimba-script.md          ← Scrimba explainer script
```

---

## Where to start for common tasks

| Task | Entry point |
|---|---|
| How an agent's terminal output reaches the UI | `hooks/usePtyParser.ts` → feeds bytes into the store; `components/PtyTerminalView.tsx` renders with xterm.js |
| Sending a message to an agent | `hooks/useHive.ts` → `hooks/queueDelivery.ts` → typed into the PTY when idle |
| How god talks to workers | `src/main/hive.ts` `send()` → writes to `hive/agents/<id>/inbox/` → `hooks.ts` nudges the PTY on `Stop` |
| Hiring a new Anchor | `AddAgentModal.tsx` → `window.apex.spawnPty()` → `index.ts` `pty:spawn` → `hive.ts` `ensureAgent()` → `pty.ts` |
| How the backend handles a message | `routes/sessions.ts` → `legend-engine/index.ts` → BullMQ → `anchor-worker.ts` → `merge-worker.ts` → SSE |
| Switching workspaces cleanly | `HivePicker.tsx` clears all `apex.*` localStorage keys, then calls `changeHome(path, 'fresh')` |
