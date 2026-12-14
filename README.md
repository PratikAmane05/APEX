<div align="center">

<img src="docs/logo.png" alt="Apex Logo" width="110" />

# APEX

**APEX: Autonomous Parallel Execution Framework with Hierarchical Agent Orchestration*

*Plan complex requests into a validated Directed Acyclic Graph (DAG), dispatch heterogeneous AI worker agents in parallel, enforce runtime budget & loop circuit breakers, and supervise every execution live.*

[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Electron](https://img.shields.io/badge/Electron-32.3-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Fastify](https://img.shields.io/badge/Fastify-4.x-000000?logo=fastify&logoColor=white)](https://fastify.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle_ORM-4169E1?logo=postgresql&logoColor=white)](https://orm.drizzle.team/)
[![Redis](https://img.shields.io/badge/Redis-BullMQ-DC382D?logo=redis&logoColor=white)](https://docs.bullmq.io/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

</div>

---

## Why Apex?

Most AI coding and research assistants run **one model, sequentially, in a single context window**. When a task spans independent modules—like implementing backend APIs, authoring UI views, and writing unit tests—a single agent wastes time executing serially, burns through context memory, and binds users to one LLM provider.

**Apex** separates **planning** from **execution**:
- **Legend (Orchestrator)** — Analyzes the goal, filters ambiguous requests, constructs a validated DAG of up to 8 subtasks, resolves dependencies, and synthesizes final outputs.
- **Anchors (Worker Agents)** — Independent specialist agents bound to any configured LLM provider (`OpenAI`, `Anthropic`, `OpenRouter`, `Groq`, `AWS Bedrock`, `Ollama`, or `Custom` OpenAI-compatible APIs) executing ready subtasks concurrently with live PTY & SSE observability.

---

## System Architecture

```mermaid
flowchart TD
    U[User Goal & Workspace] --> UI[Electron + React Desktop UI]
    UI -->|REST + JWT / Local IPC| GW[Fastify 5 API Gateway & Legend-Core]
    GW --> PF[Pre-Filters: Vagueness Check & Token Estimation]
    PF --> DAG[Plan Validator: DFS Cycle Check + Max 8 Tasks]
    DAG --> LOCK[Redis NX Distributed Lock + BullMQ Queues]
    LOCK --> ROUTER[7-Provider ModelRouter + AES-256-GCM Vault]
    ROUTER --> GUARDS[CircuitBreaker Guard + 80% Context Compactor + BFS Skip]
    GUARDS --> MERGE[5 Merge Strategies: synthesis / concat / vote / cascade / first_valid]
    MERGE --> DB[(PostgreSQL / Drizzle ORM & Redis)]
    GUARDS -->|Live SSE Telemetry & PTY Streams| UI
```

<div align="center">
  <img src="docs/screenshots/architecture.png" alt="Apex Layered Architecture" width="760" />
</div>

---

## Visual Workspace Showcase

| Live Flow & Command Center | Legend Plan Checklist |
| :---: | :---: |
| <img src="docs/screenshots/live-flow.png" alt="Apex Live Flow" width="420" /> | <img src="docs/screenshots/plan-view.png" alt="Legend Plan View" width="420" /> |
| **Kanban Task Board** | **Autonomy & Circuit Breaker** |
| <img src="docs/screenshots/task-board.png" alt="Apex Task Board" width="420" /> | <img src="docs/screenshots/autonomy.png" alt="Autonomy & Circuit Breaker" width="420" /> |

---

## Core Engineering Capabilities

- **Formally Validated DAG Scheduler (`backend/src/services/legend-engine/`)**
  - Three-color depth-first cycle detector (`detectCycle`) returns exact cyclic paths before execution starts.
  - Redis NX schedule locks (`sched_lock:<sessionId>`) prevent race conditions across concurrent BullMQ worker completions.
  - Priority-sorted ready dispatch (`selectReadyTaskIds`) paired with transitive BFS failure skipping (`selectSkipTaskIds`) halts doomed downstream tasks immediately if an upstream dependency fails.
- **Model-Agnostic Routing & Encrypted Vault (`backend/src/services/model-router/`)**
  - Supports **7 provider adapters**: `openai`, `anthropic`, `openrouter`, `ollama`, `groq`, `bedrock`, and `custom`.
  - User API keys are encrypted at rest with **AES-256-GCM** in PostgreSQL and masked from all API responses.
- **Five Result Merge Strategies (`merge.ts`)**
  - `synthesis` (Legend LLM fusion), `concat` (priority-ordered Markdown), `vote` (LLM judge selection), `cascade` (terminal sink selection), and `first_valid`.
- **Non-Destructive Runtime Safety (`src/main/breaker.ts` & `context-service/`)**
  - **Steer-First `CircuitBreaker`**: Monitors repeated tool hashes (default 8), consecutive API errors (default 5), output velocity spikes (`> 60k tok/min`), and two-beat no-progress timeouts across a monotonic `healthy → steering → constrained → stopped` ladder (`hardStop` off by default).
  - **Sliding-Window Context Compactor**: Automatically triggers at **80% of the worker token cap** (`3,277 / 4,096` tokens) while keeping the 20 most recent non-system messages intact.

---

## Verified Benchmark & Test Highlights

| Evaluation Dimension | Measured Outcome |
| :--- | :--- |
| **TypeScript Static Check** | `0` errors across Main (`tsconfig.node.json`), Renderer (`tsconfig.web.json`), and Backend (`backend/tsconfig.json`) |
| **Desktop Test Suite** | `856 / 856` passing on macOS baseline (`816 / 856` inside native Windows sandbox across 110 suites) |
| **Multi-Topology DAG Speed-up** | `1.00×` (Linear/Single) up to **`5.47×` (`-81.5%`)** on 8 parallel tasks (`N = 5,000` paired trials/shape) |
| **Context Window Compaction** | Reduces 100-turn active context from `9,113` to `1,845` tokens (**`79.8%` memory saved**) |
| **CircuitBreaker Precision** | **`0%` false alarms** on healthy sessions; **`100%` runaway catch** in `2.0` mean beats (`N = 400` runs) |
| **Deterministic Kernel Speed** | `validatePlan p50 = 5.63 µs`, `detectCycle p50 = 1.47 µs`, `ready + skip p50 = 1.20 µs` (`V = 8`) |
| **Token Estimation Pre-Filter** | Cuts estimation MAPE from `51.35%` to **`17.97%`** across 24 TS/MD/JSON workspace files |

<div align="center">
  <img src="docs/screenshots/dag-speedup.png" alt="DAG Speedup Benchmark" width="49%" />
  <img src="docs/screenshots/context-compaction.png" alt="Context Compaction Curve" width="49%" />
</div>

---

## Project Structure

```text
apex/
├── src/
│   ├── main/            # Electron main process, CircuitBreaker, hook server, PTY & SQLite store
│   ├── preload/         # Typed IPC contextBridge API
│   ├── renderer/        # React UI (Live Flow canvas, Plan View, Command Center, Kanban, 3D Office)
│   └── shared/          # Cross-process schemas, model catalog & shared types
├── backend/
│   └── src/
│       ├── routes/      # Fastify REST & SSE routes (/auth, /projects, /model-configs, /anchors, /session, /workspace, /health)
│       ├── schema/      # Drizzle ORM PostgreSQL schema (8 relational tables)
│       ├── queues/      # BullMQ queues & workers (anchor-worker, merge-worker, context-worker)
│       └── services/    # legend-engine (DAG, validate, merge), model-router, context-service, workspace jail
├── test/                # 110+ automated unit & integration suites
├── docs/                # Architecture specs, benchmark telemetry & screenshots
├── build/ & resources/  # App icons, bundled agent skills & packaging helpers
└── tools/ & scripts/    # Sidecar copy scripts & Windows ConPTY guards
```

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js 20+** (`v22 LTS` verified)
- **PostgreSQL** database URL (local or cloud Neon)
- **Redis 7/8** on `127.0.0.1:6379` (WSL 2 `redis-server`, Docker `redis:7-alpine`, or Windows `taizod1024.redis-windows-fork` / Memurai)

### 1. Configure & Run Backend API (`localhost:3001`)
```bash
cd backend
cp .env.example .env
# Fill DATABASE_URL, REDIS_URL, BULLMQ_REDIS_URL, JWT_SECRET, ENCRYPTION_KEY (64 hex chars), and provider API keys
npm install
npm run build
npm start
```
Verify live health: `curl http://localhost:3001/health`

### 2. Run Electron Desktop App (`localhost:5173`)
```bash
# From repo root (apex/)
npm install
npm run typecheck
npm run dev
```
> **Windows Tip:** If launching from an Electron-hosted terminal (where `ELECTRON_RUN_AS_NODE=1` may be inherited), clear that variable first in PowerShell:
> ```powershell
> Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
> npm run dev
> ```

---

## Team & Acknowledgements

- **Developed by:** Suraj Singh Bayas (Roll No. 13), Pratik Amane (Roll No. 10), Tarang Shah (Roll No. 60), Aman Rahangdale (Roll No. 39)
- **Guided by:** Prof. G. N. Chanderki — Department of Artificial Intelligence & Data Science Engineering, N. K. Orchid College of Engineering & Technology, Solapur (AY 2026–2027)
- **Foundation:** Built upon the open-source MIT-licensed [Munder Difflin](LICENSE) workspace harness.
