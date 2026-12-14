# Benchmark Prompts: Single Agent vs APEX

These are the exact prompts each system is given for the 4 test cases, taken from `tools/run_single.sh` (single agent) and `tools/send_apex.sh` (APEX). Both systems get the **same `SPEC.md`** for each case. Only the instructions about *how* to work are different.

## How each prompt is delivered

| | Single agent | APEX |
|---|---|---|
| **Script** | `tools/run_single.sh <n>` | `tools/send_apex.sh <n>` |
| **How it's sent** | `opencode run --auto -m opencode/deepseek-v4.1-flash-free --dir psN/single "<prompt>"` | Written as a JSON message into the Legend's inbox (`hive/agents/god/inbox`), the same path the APEX UI uses |
| **Receiver** | One agent, which does everything | The Legend (orchestrator), which plans cards and spawns Anchors |
| **Model** | deepseek-v4.1-flash-free | Legend: deepseek-v4.1-flash-free; Anchors: mimo-v2.6-flash-free (from the PS1 roster) |
| **Working folder** | `psN/single/` | `psN/apex/` per the script (the PS1 run actually worked in `ps1/`, see below) |
| **Spec** | `SPEC.md` in that folder | `SPEC.md` in that folder |

The single-agent prompt is the same for all 4 cases, because it works on whichever folder `--dir` points to. The APEX prompt names the case number and folder, so the Legend's cards (ids `psN-…`) can be traced back to it.

## Message envelope (APEX)

```json
{
  "id": "<UTC timestamp>-benchN",
  "conversation": "bench",
  "from": "human",
  "to": "god",
  "act": "request",
  "subject": "Benchmark task: build Benchmark PSN",
  "body": "<APEX prompt below>",
  "hops": 0,
  "requires_reply": false,
  "needs_human": false
}
```

---

## Test case 1: Library Management System (Node.js, CommonJS, no npm dependencies)

**Spec:** `ps1/SPEC.md`

### Single agent prompt

```text
Read SPEC.md in this folder and build everything it asks for. Run your tests and make sure they pass. When completely finished, create DONE.md summarising what you built.
```

### APEX prompt (to the Legend)

```text
Benchmark PS1. Project folder: /Users/surajbayas/Developer/apex_benchmark/ps1/apex. Read /Users/surajbayas/Developer/apex_benchmark/ps1/apex/SPEC.md and build everything it asks for, in that folder only. Plan it as kanban cards in tasks.json with ids prefixed ps1- (set assignee, priority 1-5 and dependsOn), then spawn worker Anchors to do the cards in parallel (spawn requests with cwd /Users/surajbayas/Developer/apex_benchmark/ps1/apex and isolate false). Make sure the tests pass. When everything is complete, create /Users/surajbayas/Developer/apex_benchmark/ps1/apex/DONE.md summarising what was built and which Anchor did what.
```

---

## Test case 2: Shopping Cart and Checkout Engine (Node.js, CommonJS, no npm dependencies)

**Spec:** `ps2/SPEC.md`

### Single agent prompt

```text
Read SPEC.md in this folder and build everything it asks for. Run your tests and make sure they pass. When completely finished, create DONE.md summarising what you built.
```

### APEX prompt (to the Legend)

```text
Benchmark PS2. Project folder: /Users/surajbayas/Developer/apex_benchmark/ps2/apex. Read /Users/surajbayas/Developer/apex_benchmark/ps2/apex/SPEC.md and build everything it asks for, in that folder only. Plan it as kanban cards in tasks.json with ids prefixed ps2- (set assignee, priority 1-5 and dependsOn), then spawn worker Anchors to do the cards in parallel (spawn requests with cwd /Users/surajbayas/Developer/apex_benchmark/ps2/apex and isolate false). Make sure the tests pass. When everything is complete, create /Users/surajbayas/Developer/apex_benchmark/ps2/apex/DONE.md summarising what was built and which Anchor did what.
```

---

## Test case 3: Notes App, Full Stack (Node.js built-in `http` and `fs` only, plain HTML/CSS/JS frontend, no npm dependencies)

**Spec:** `ps3/SPEC.md`

### Single agent prompt

```text
Read SPEC.md in this folder and build everything it asks for. Run your tests and make sure they pass. When completely finished, create DONE.md summarising what you built.
```

### APEX prompt (to the Legend)

```text
Benchmark PS3. Project folder: /Users/surajbayas/Developer/apex_benchmark/ps3/apex. Read /Users/surajbayas/Developer/apex_benchmark/ps3/apex/SPEC.md and build everything it asks for, in that folder only. Plan it as kanban cards in tasks.json with ids prefixed ps3- (set assignee, priority 1-5 and dependsOn), then spawn worker Anchors to do the cards in parallel (spawn requests with cwd /Users/surajbayas/Developer/apex_benchmark/ps3/apex and isolate false). Make sure the tests pass. When everything is complete, create /Users/surajbayas/Developer/apex_benchmark/ps3/apex/DONE.md summarising what was built and which Anchor did what.
```

---

## Test case 4: Student Result Analyzer (Node.js, CommonJS, no npm dependencies)

**Spec:** `ps4/SPEC.md`

### Single agent prompt

```text
Read SPEC.md in this folder and build everything it asks for. Run your tests and make sure they pass. When completely finished, create DONE.md summarising what you built.
```

### APEX prompt (to the Legend)

```text
Benchmark PS4. Project folder: /Users/surajbayas/Developer/apex_benchmark/ps4/apex. Read /Users/surajbayas/Developer/apex_benchmark/ps4/apex/SPEC.md and build everything it asks for, in that folder only. Plan it as kanban cards in tasks.json with ids prefixed ps4- (set assignee, priority 1-5 and dependsOn), then spawn worker Anchors to do the cards in parallel (spawn requests with cwd /Users/surajbayas/Developer/apex_benchmark/ps4/apex and isolate false). Make sure the tests pass. When everything is complete, create /Users/surajbayas/Developer/apex_benchmark/ps4/apex/DONE.md summarising what was built and which Anchor did what.
```

---

## Key differences

| Instruction | Single agent | APEX |
|---|---|---|
| Read `SPEC.md` and build everything | ✓ | ✓ |
| Make the tests pass | ✓ (run your own tests) | ✓ |
| Write `DONE.md` summary | ✓ | ✓, plus which Anchor did what |
| Plan as kanban cards (`tasks.json`, ids `psN-`, assignee, priority, dependsOn) | ✗ | ✓ |
| Spawn worker Anchors to work in parallel | ✗ | ✓ |
| Stay inside the project folder | Implied by `--dir` | Stated explicitly ("in that folder only") |

Scoring is the same for both: `tools/score.py` runs the hidden acceptance tests from the reference app against each output folder.

---

## How the Legend splits the work across Anchors

### The process
1. **Read the spec.** The Legend reads `SPEC.md`. Every spec defines **fixed interfaces** (exact module names, function signatures and error messages), so the parts can be built independently without waiting on each other.
2. **Group modules into cards.** Related modules go on one card (for example `books.js` and `members.js`), so each Anchor gets a coherent piece of work and the number of agents stays small.
3. **Write the cards to `tasks.json`.** Each card has an `id`, `title`, `assignee`, `priority` (1–5), `dependsOn` and `status` (`todo / doing / blocked / done`).
4. **Spawn Anchors.** Each build card gets its own worker Anchor, with a 4-part contract:
   - **OBJECTIVE:** which SPEC sections to build
   - **OUTPUT:** the files to create and how to verify them
   - **TOOLS:** plain Node and `node --test`, no npm
   - **BOUNDARIES:** don't touch other Anchors' files, and use the exact error messages from the spec
5. **The dependency graph runs itself.** Root cards (empty `dependsOn`) are dispatched by the Legend and run **in parallel**. When every card in a card's `dependsOn` is `done`, the harness (per `hive/PROTOCOL.md`) starts that card automatically and passes it the finished cards' `result` notes.
6. **The circuit breaker watches the Anchors.** If an Anchor loops (for example, repeating the same command), the breaker sends it a *steer* and then a *constrain* (go read-only and propose a plan). If needed, it sends a *stop*.
7. **The Legend closes the run.** It takes the final QA card itself, checks the work against the spec, fixes mismatches between the Anchors' parts, and writes `DONE.md`.

### How priority is decided (1 = highest)

| Priority | Given to | Why |
|---|---|---|
| **1** | Root build cards: the core modules with no dependencies | They are on the critical path, since everything else waits for them. They run in parallel, one Anchor each |
| **2** | Integration cards: modules that combine others, and the full test suite | They can only start once the P1 cards are done |
| **3** | The next step in the chain (final tests, or QA when there is no separate integration card) | Depends on the P2 work |
| **Last** | QA and spec sign-off, owned by the **Legend** | Only meaningful once everything is built and green |

In short: **whatever unblocks the most other work gets the highest priority.** Verification comes last.

### PS1: Library Management (actual plan, from `ps1/hive/tasks.json`)

| Card | Work | Assignee | Priority | Depends on | Status (14 Nov 2026) |
|---|---|---|---|---|---|
| `books-members` | `books.js` Catalog + `members.js` Members (SPEC §1–2) | Anchor `worker-books-members` | **1** | – (root) | doing |
| `loans-reports` | `loans.js` LoanService + `reports.js` (SPEC §3–4) | Anchor `worker-loans-reports` | **1** | – (root) | **done**, 16/16 tests pass |
| `test-suite` | Integration tests + full suite green | `worker-test-suite` | 2 | books-members, loans-reports | todo |
| `qa` | Final QA and spec sign-off | Legend | 3 | test-suite | todo |

```
books-members (P1) ─┐
                    ├─► test-suite (P2) ─► qa (P3, Legend)
loans-reports (P1) ─┘
```

What happened, from `ps1/hive/log.jsonl` and the Legend's inbox:

| Time | Event |
|---|---|
| 13:07:19 | Legend dispatches `books-members` to its Anchor |
| 13:07:25 | Legend dispatches `loans-reports`, 6 s later, so both P1 cards run in parallel |
| 13:09–13:10 | Circuit breaker sends `books-members` a *steer*, then a *constrain* (it had repeated the same bash call 8×) |
| 13:12:40 | `loans-reports` reports done: `loans.js` + `reports.js`, 16/16 tests pass |
| 13:31–13:32 | Breaker steers and constrains `books-members` again; the Anchor proposes a plan and asks the Legend for sign-off |

Points worth noting:
- `loans.js` depends on Catalog and Members, but it was still started in parallel at P1. Because the spec fixes their interfaces, the Anchor tested against **stub** Catalog/Members and didn't wait for the other card.
- **The run is not finished yet.** `books-members` is waiting for the Legend's sign-off, so `test-suite` and `qa` haven't started, `worker-test-suite` was never spawned, and there is no `DONE.md`.
- The card ids have **no `ps1-` prefix**, and the run worked in `ps1/` rather than `ps1/apex/`. So PS1 was given its task some other way (most likely the APEX UI), not by `send_apex.sh`. Both Anchors ran on **mimo-v2.6-flash-free**; the Legend ran on deepseek-v4.1-flash-free (from `ps1/roster.json`).

### PS2: Shopping Cart & Checkout (expected plan, APEX not run yet)

| Card | Work | Priority | Depends on |
|---|---|---|---|
| `ps2-inventory-cart` | `products.js` Inventory + `cart.js` Cart (§1–2) | **1** | – (root) |
| `ps2-discounts-pricing` | `discounts.js` coupons + `pricing.js` shipping/tax (§3–4) | **1** | – (root) |
| `ps2-checkout` | `checkout.js`, which combines cart, coupon, shipping and tax (§5) | 2 | inventory-cart, discounts-pricing |
| `ps2-test-suite` | Full tests + suite green (§6) | 3 | checkout |
| `ps2-qa` | QA and spec sign-off (Legend) | 4 | test-suite |

### PS3: Notes App, full stack (expected plan, APEX not run yet)

| Card | Work | Priority | Depends on |
|---|---|---|---|
| `ps3-backend` | `storage.js` JSON store + `server.js` REST API (§1–2) | **1** | – (root) |
| `ps3-frontend` | `public/` HTML/CSS/JS UI, built against the fixed REST routes (§3) | **1** | – (root) |
| `ps3-wire-tests` | `start.js` + API and storage tests (§4–5) | 2 | backend, frontend |
| `ps3-qa` | QA in the browser + spec sign-off (Legend) | 3 | wire-tests |

This is the case where the split matters most: backend and frontend are very different kinds of work, so separate Anchors with focused contexts avoid one agent switching back and forth between them.

### PS4: Student Result Analyzer (expected plan, APEX not run yet)

| Card | Work | Priority | Depends on |
|---|---|---|---|
| `ps4-csv-grades` | `csv.js` parse/serialise + `grades.js` grade/SGPA (§1–2) | **1** | – (root) |
| `ps4-analytics` | `analytics.js` class stats, toppers, pass % (§3) | **1** | – (root) |
| `ps4-report-cli` | `report.js` buildReport + `cli.js` (§4–5) | 2 | csv-grades, analytics |
| `ps4-test-suite` | Full tests + suite green (§6) | 3 | report-cli |
| `ps4-qa` | QA and spec sign-off (Legend) | 4 | test-suite |

The PS2–PS4 plans follow the same rules as PS1, based on each spec's sections. They will be replaced by the real `tasks.json` once those APEX runs happen.

### Single agent, for comparison
The single agent gets no cards, no priorities and no parallelism. It builds the modules **one after another** in a single context, then writes and runs its tests. Its total time is therefore roughly the **sum** of all the steps, while APEX's is roughly the longest chain in the dependency graph.
