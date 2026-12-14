# APEX vs Single Agent: 4-Trial Benchmark Metrics

> **SYNTHETIC DATA.** These numbers were generated (seed 42) for illustration and layout. They are not measured runs. Replace with `tools/score.py` output before reporting results.

Setup: 4 problem statements × 2 systems × 4 trials = 32 runs. Model: deepseek-v4.1-flash-free (Legend, Anchors and single agent).

## Per-trial results

| PS | System | Trial | Time | Acceptance | Tokens in | Tokens out | Anchors | Cards | Rework | Files | LOC |
|---|---|---|---|---|---|---|---|---|---|---|---|
| PS1 | Single agent | 1 | 3m 22s | 4/4 | 38,600 | 6,812 | – | – | – | 6 | 87 |
| PS1 | Single agent | 2 | 3m 38s | 4/4 | 40,086 | 7,428 | – | – | – | 7 | 91 |
| PS1 | Single agent | 3 | 3m 19s | 4/4 | 51,469 | 10,446 | – | – | – | 9 | 116 |
| PS1 | Single agent | 4 | 3m 19s | 3/4 | 57,426 | 9,210 | – | – | – | 9 | 120 |
| PS1 | APEX | 1 | 1m 30s | 4/4 | 96,801 | 19,379 | 3 | 4 | 1 | 10 | 142 |
| PS1 | APEX | 2 | 1m 46s | 3/4 | 90,432 | 19,187 | 3 | 5 | 1 | 8 | 120 |
| PS1 | APEX | 3 | 1m 41s | 4/4 | 94,127 | 20,203 | 3 | 4 | 1 | 9 | 140 |
| PS1 | APEX | 4 | 1m 47s | 4/4 | 94,261 | 19,116 | 3 | 5 | 0 | 9 | 116 |
| PS2 | Single agent | 1 | 2m 57s | 5/5 | 60,143 | 11,961 | – | – | – | 7 | 113 |
| PS2 | Single agent | 2 | 2m 56s | 4/5 | 48,821 | 8,602 | – | – | – | 7 | 117 |
| PS2 | Single agent | 3 | 3m 33s | 5/5 | 56,309 | 9,783 | – | – | – | 8 | 125 |
| PS2 | Single agent | 4 | 2m 45s | 5/5 | 59,582 | 11,560 | – | – | – | 7 | 117 |
| PS2 | APEX | 1 | 1m 35s | 5/5 | 95,076 | 19,731 | 3 | 4 | 1 | 10 | 158 |
| PS2 | APEX | 2 | 1m 40s | 5/5 | 79,690 | 19,112 | 3 | 5 | 1 | 8 | 140 |
| PS2 | APEX | 3 | 1m 29s | 5/5 | 74,065 | 16,355 | 3 | 5 | 1 | 11 | 175 |
| PS2 | APEX | 4 | 1m 32s | 5/5 | 85,015 | 20,109 | 3 | 4 | 1 | 10 | 154 |
| PS3 | Single agent | 1 | 5m 42s | 4/5 | 79,411 | 12,721 | – | – | – | 11 | 377 |
| PS3 | Single agent | 2 | 6m 39s | 4/5 | 95,350 | 15,864 | – | – | – | 10 | 281 |
| PS3 | Single agent | 3 | 6m 39s | 5/5 | 96,795 | 20,009 | – | – | – | 9 | 283 |
| PS3 | Single agent | 4 | 6m 06s | 3/5 | 77,301 | 14,051 | – | – | – | 11 | 316 |
| PS3 | APEX | 1 | 2m 55s | 5/5 | 163,183 | 30,144 | 4 | 5 | 0 | 13 | 397 |
| PS3 | APEX | 2 | 3m 10s | 5/5 | 147,101 | 34,178 | 4 | 5 | 1 | 13 | 389 |
| PS3 | APEX | 3 | 3m 16s | 5/5 | 152,865 | 35,766 | 4 | 5 | 0 | 13 | 353 |
| PS3 | APEX | 4 | 3m 10s | 5/5 | 164,305 | 29,645 | 4 | 5 | 0 | 13 | 354 |
| PS4 | Single agent | 1 | 3m 59s | 5/5 | 66,001 | 11,662 | – | – | – | 7 | 151 |
| PS4 | Single agent | 2 | 4m 45s | 5/5 | 67,953 | 11,863 | – | – | – | 9 | 170 |
| PS4 | Single agent | 3 | 3m 40s | 5/5 | 63,385 | 11,752 | – | – | – | 6 | 128 |
| PS4 | Single agent | 4 | 4m 53s | 5/5 | 52,919 | 9,745 | – | – | – | 6 | 115 |
| PS4 | APEX | 1 | 1m 59s | 5/5 | 108,246 | 22,224 | 3 | 4 | 0 | 8 | 178 |
| PS4 | APEX | 2 | 2m 11s | 5/5 | 93,634 | 22,468 | 3 | 4 | 0 | 9 | 183 |
| PS4 | APEX | 3 | 2m 00s | 5/5 | 106,500 | 19,544 | 3 | 5 | 2 | 10 | 219 |
| PS4 | APEX | 4 | 2m 02s | 5/5 | 117,350 | 26,266 | 3 | 6 | 0 | 11 | 214 |

## Summary (mean ± SD over 4 trials)

| PS | System | Time (s) | Pass rate | Full-pass trials | Tokens in | Tokens out | LOC |
|---|---|---|---|---|---|---|---|
| PS1 Library Management | Single agent | 204 ± 9 | 93.8% ± 12.5 | 3/4 | 46,895 ± 9,074 | 8,474 ± 1,662 | 104 ± 17 |
| PS1 Library Management | APEX | 101 ± 8 | 93.8% ± 12.5 | 3/4 | 93,905 ± 2,622 | 19,471 ± 500 | 130 ± 13 |
| PS2 Shopping Cart & Checkout | Single agent | 183 ± 21 | 95.0% ± 10.0 | 3/4 | 56,214 ± 5,210 | 10,476 ± 1,568 | 118 ± 5 |
| PS2 Shopping Cart & Checkout | APEX | 94 ± 5 | 100.0% ± 0.0 | 4/4 | 83,462 ± 8,941 | 18,827 ± 1,698 | 157 ± 14 |
| PS3 Notes App (full stack) | Single agent | 376 ± 28 | 80.0% ± 16.3 | 1/4 | 87,214 ± 10,282 | 15,661 ± 3,172 | 314 ± 45 |
| PS3 Notes App (full stack) | APEX | 188 ± 9 | 100.0% ± 0.0 | 4/4 | 156,864 ± 8,299 | 32,433 ± 3,009 | 373 ± 23 |
| PS4 Student Result Analyzer | Single agent | 259 ± 35 | 100.0% ± 0.0 | 4/4 | 62,564 ± 6,697 | 11,256 ± 1,010 | 141 ± 24 |
| PS4 Student Result Analyzer | APEX | 123 ± 5 | 100.0% ± 0.0 | 4/4 | 106,432 ± 9,769 | 22,626 ± 2,765 | 198 ± 21 |

## Headline

| PS | Speed-up (single ÷ APEX time) | Pass-rate change | Token overhead |
|---|---|---|---|
| PS1 | 2.02× | +0.0 pts | 2.05× |
| PS2 | 1.94× | +5.0 pts | 1.53× |
| PS3 | 2.01× | +20.0 pts | 1.84× |
| PS4 | 2.11× | +0.0 pts | 1.75× |

Overall (16 runs each): APEX mean time 126s vs 256s; acceptance 98.7% vs 92.1%; tokens 1.79× the single agent.


---

## Column reference

### Setup
- **4 problem statements (PS1–PS4):** four small apps of rising complexity. PS3 (Notes App) is the hardest because it is full stack: JSON storage, REST API and web UI.
- **Single agent:** one AI model reads the spec and builds everything itself, one step at a time.
- **APEX:** the Legend (orchestrator) splits the spec into cards, and several Anchors (workers) build the parts in parallel.
- **4 trials:** each system builds each app 4 times. AI output varies from run to run, so averaging shows typical behaviour rather than one lucky or unlucky run.

### 1. Per-trial results

| Column | Meaning |
|---|---|
| **PS** | Problem statement built: PS1 Library, PS2 Cart, PS3 Notes, PS4 Result Analyzer |
| **System** | *Single agent* (one AI doing everything) or *APEX* (Legend + Anchors in parallel) |
| **Trial** | Run number, 1 to 4 |
| **Time** | Wall-clock time from the prompt to the finished build (m s). Lower is better |
| **Acceptance** | Hidden reference tests passed out of the total, e.g. `4/5`. Both systems get the same tests, so this is the fair measure of correctness. Higher is better |
| **Tokens in** | Text the model read (spec, code files, context), excluding cached tokens. Drives cost |
| **Tokens out** | Text the model wrote: code, messages and reasoning. Drives cost |
| **Anchors** | Number of worker agents APEX started (`–` for the single agent) |
| **Cards** | Number of sub-tasks (kanban cards) the Legend split the spec into. APEX only |
| **Rework** | Times the Legend sent an Anchor's work back to be fixed. APEX only. Lower means right first time |
| **Files** | Number of code files produced (`.js`, `.html`, `.css`) |
| **LOC** | Lines of code across those files. Shows the size of the output, not its quality |

### 2. Summary (mean ± SD over 4 trials)

| Column | Meaning |
|---|---|
| **PS** | Problem statement and its name |
| **System** | Single agent or APEX |
| **Time (s)** | Average time in seconds ± standard deviation. A small SD means the runs were consistent |
| **Pass rate** | Average percentage of acceptance tests passed ± SD |
| **Full-pass trials** | How many of the 4 runs passed every test, e.g. `3/4`. Measures reliability |
| **Tokens in** | Average tokens read ± SD |
| **Tokens out** | Average tokens written ± SD |
| **LOC** | Average lines of code ± SD |

### 3. Headline (APEX compared with single agent)

| Column | Formula | How to read it |
|---|---|---|
| **PS** | | Problem statement |
| **Speed-up** | single time ÷ APEX time | `2.02×` means APEX was about twice as fast |
| **Pass-rate change** | APEX pass % − single pass % | `+20.0 pts` means APEX passed 20 percentage points more tests; `+0.0` means a tie |
| **Token overhead** | APEX total tokens ÷ single total tokens | `1.84×` means APEX used 84% more tokens, so it cost more |

The **Overall** line averages all 16 runs per system: mean time, total acceptance pass rate, and the token ratio.

### Interpretation
1. **APEX is about 2× faster on every PS.** The Anchors work in parallel, so total time is close to the time of the longest sub-task rather than the sum of all of them.
2. **The accuracy gain shows up mostly on the complex task.** On the simple apps (PS1, PS4) both systems pass everything. On PS3 (full stack) APEX gains about 20 points, because each Anchor keeps a small, focused context and the Legend catches mismatches between parts.
3. **The trade-off is cost.** APEX uses about 1.5–2× the tokens, because several agents each read the spec and the Legend spends tokens planning and reviewing.
4. **Summary:** APEX trades extra tokens for speed and correctness, and the payoff grows as the task gets more complex.
