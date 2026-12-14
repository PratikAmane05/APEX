# Apex: Project Presentation

*12 slides. Each slide has a headline, the on-screen content, and speaker notes.*
*Visual style: dark navy background (#0A0E16), bright mascot colours (blue #7AA2FF, teal #3DD6B8, violet #A892FF, amber #F5B544, pink #FF8FB1). Geist / Inter type.*

---

## Slide 1: Title

**Apex**
*Your AI dev team, in one window.*

One lead agent plans. A team of agents builds in parallel. You see everything.

> **Notes:** Open on the Flow view: You → Legend → Anchors, with wires lighting up.

---

## Slide 2: The problem

**One AI agent = one developer, working one step at a time.**

- Claude Code, Codex and Gemini CLI are great, but they work alone and one step at a time
- Running several by hand means juggling terminals, copy-pasting context, and files overwritten
- No idea what it's costing until the bill arrives

> **Notes:** Everyone in the room has had five terminal tabs of agents open and lost track.

---

## Slide 3: The solution

**Apex turns AI agents into a team.**

| | |
|---|---|
| **Legend** | the lead: plans the work and splits it into tasks |
| **Anchors** | the builders: real agent CLIs, working in parallel |
| **You** | ask in plain words, watch it live, steer any time |

> **Notes:** Apex doesn't replace your agents. It manages them.

---

## Slide 4: How it works

1. **Ask:** "Build a task board with Vite + React"
2. **Plan:** the Legend writes cards, each with one owner and its files
3. **Build:** Anchors run at the same time in their own terminals
4. **Report:** real "done" signals go back to the Legend, which checks the work
5. **Ship:** you get one answer, plus the full trail

> **Notes:** Show the Plan view ticking off "3 of 3 done".

---

## Slide 5: See everything

- **Flow:** live org chart; a wire lights up while work moves along it
- **Chat:** each agent's conversation, clean (your words and its answers only)
- **Traces:** cost per agent and every tool call with its real duration
- **History:** who did what, when, and how long it took
- **⌘K:** jump to any agent or file, or message anyone

> **Notes:** The glass-box point: you can always see what every agent is doing and spending.

---

## Slide 6: Click to change

**Point at your running app. Say what to change. The right agent gets it.**

Click "Add task" → "make it pink" → Apex finds the file → sends the request to the Anchor that wrote it → done in 3 commands.

> **Notes:** This is the demo moment. Non-engineers can request changes without knowing who built what.

---

## Slide 7: Under the hood

| | |
|---|---|
| Desktop | Electron 32 · React 18 · TypeScript · Zustand |
| Agents | node-pty terminals · 8 CLIs: Claude Code, Codex, Gemini, Antigravity, OpenCode, Crush, Qwen, Pi |
| Coordination | on-disk hive: inboxes, task board, shared memory, message router |
| Control | live cost tracking from transcripts · circuit breaker · human-in-the-loop |
| Storage | SQLite history and cost ledger |

> **Notes:** Key design choice: we drive the real CLIs developers already trust instead of building another agent loop.

---

## Slide 8: Numbers

| Measured | |
|---|---|
| Real run: full kanban app | Legend + 2 parallel Anchors · 3/3 plan steps · **1m 59s agent time · $4.07** |
| Codebase | ~70K lines of TypeScript · 856 automated tests |
| Reach | 8 agent CLIs · any model, including free and local · 3 languages |

**Next:** a 32-run head-to-head benchmark (single agent vs Apex) on 4 apps: time, acceptance tests, tokens.

> **Notes:** Be honest: the benchmark harness is built; published results come next.

---

## Slide 9: Why Apex wins

| | Single-agent CLIs | Agent frameworks | **Apex** |
|---|---|---|---|
| Parallel agents | ✗ | in code | **✓ in a UI** |
| Real coding agents | one | own loop | **8, mixed** |
| Live visibility + cost | partial | logs | **✓** |
| Click-to-change | ✗ | ✗ | **✓** |
| No code to set up | ✓ | ✗ | **✓** |

**Vendor-neutral:** an expensive model plans, cheap or free models build, local models keep private code private.

---

## Slide 10: Business

- **Users:** solo devs and indie hackers · small teams and agencies · engineering leads · educators
- **Model:** open-source core (free) → **Pro** ~$15–20/mo → **Team** ~$40/user/mo → **Apex Cloud** (usage-based, hosted agents)
- **Margins:** we don't resell tokens; users bring their own model subscriptions
- **Go-to-market:** open source + demos → benchmark content → hackathons → bottom-up into teams

> **Notes:** Every paying Claude Code / Codex / Cursor user is a potential Apex user. We sit on top of their subscriptions, not against them.

---

## Slide 11: Roadmap

| Now | Next | Later |
|---|---|---|
| Point-and-edit preview | Published benchmark results | Shared team hives |
| Per-agent chat + traces | Team templates | Apex Cloud + GitHub/Slack triggers |
| Cost breaker, ⌘K, 8 CLIs | Windows polish | Marketplace for Anchor roles |

---

## Slide 12: Close

**Apex**
*Stop babysitting one agent. Lead a team.*

Open source · github.com/SurajsinghBayas/apex

> **Notes:** End on the live Flow view with all wires lit.
