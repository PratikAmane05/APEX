/**
 * Task flow — the pure decision logic behind "when a card finishes, what starts".
 *
 * The ledger (`hive/tasks.json`) is hand-written by the orchestrator and by
 * workers, so the harness cannot hook the write; it POLLS the file and diffs
 * statuses. This module owns the diff and the rules that turn a diff into
 * actions (unblock, dispatch, spawn, or "stranded — tell god"). Main applies
 * them; nothing here touches disk or the hive.
 *
 * Auto-dispatch consent is IMPLICIT for chained cards and EXPLICIT for roots:
 * a card with a non-empty `dependsOn` was written as part of a plan, so the
 * harness starts it the moment its dependencies finish; a root card (no deps)
 * is only auto-started when it carries `autoDispatch: true`, because the
 * orchestrator may well have dispatched it by hand already.
 */

export type FlowStatus = 'todo' | 'doing' | 'blocked' | 'done';

export interface FlowSpawn {
  cwd: string;
  name?: string;
  command?: string;
  provider?: string;
  model?: string;
  isolate?: boolean;
  tokenCap?: number;
  character?: string;
  accent?: string;
}

/** The fields of a ledger card the flow rules read. Everything else passes through. */
export interface FlowTask {
  id: string;
  title?: string;
  description?: string;
  assignee?: string;
  status?: string;
  dependsOn?: unknown;
  priority?: unknown;
  /** ISO stamp set by the harness the moment it auto-dispatched the card. */
  dispatchedAt?: string;
  /** Root-card consent: start this card automatically even with no deps. */
  autoDispatch?: boolean;
  /** Worker to spawn for this card when no live assignee can take it. */
  spawn?: FlowSpawn;
  humanQA?: Array<{ q?: string; a?: string }>;
  result?: string;
}

export interface Transition { id: string; from: FlowStatus | null; to: FlowStatus }

export type FlowAction =
  | { kind: 'unblock'; id: string }
  | { kind: 'dispatch'; id: string; agentId: string }
  | { kind: 'spawn'; id: string; spawn: FlowSpawn }
  | { kind: 'stranded'; id: string; reason: string };

const STATUSES: ReadonlySet<string> = new Set(['todo', 'doing', 'blocked', 'done']);

export function statusOf(task: FlowTask): FlowStatus {
  return STATUSES.has(String(task.status)) ? (task.status as FlowStatus) : 'todo';
}

export function depsOf(task: FlowTask): string[] {
  const raw = (task as { dependsOn?: unknown; deps?: unknown }).dependsOn
    ?? (task as { deps?: unknown }).deps;
  return Array.isArray(raw) ? raw.filter((d): d is string => typeof d === 'string' && d.length > 0) : [];
}

export function isFlowTask(value: unknown): value is FlowTask {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && typeof (value as { id?: unknown }).id === 'string' && (value as { id: string }).id.length > 0;
}

/** A card waiting on the human must never be auto-unblocked by a sibling finishing. */
export function hasOpenHumanAsk(task: FlowTask): boolean {
  const qa = Array.isArray(task.humanQA) ? task.humanQA : [];
  const last = qa[qa.length - 1];
  return !!last && typeof last.q === 'string' && !(typeof last.a === 'string' && last.a.trim());
}

export function depsSatisfied(task: FlowTask, byId: Map<string, FlowTask>): boolean {
  return depsOf(task).every((dep) => {
    const d = byId.get(dep);
    // An unknown dependency id is treated as satisfied: a typo must not freeze a
    // plan forever, and god sees the card move and can correct it.
    return !d || statusOf(d) === 'done';
  });
}

/** Status changes between the last snapshot and the current ledger. */
export function diffTransitions(prev: ReadonlyMap<string, FlowStatus>, tasks: FlowTask[]): Transition[] {
  const out: Transition[] = [];
  for (const t of tasks) {
    const to = statusOf(t);
    const from = prev.get(t.id) ?? null;
    if (from !== to) out.push({ id: t.id, from, to });
  }
  return out;
}

export function snapshotStatuses(tasks: FlowTask[]): Map<string, FlowStatus> {
  return new Map(tasks.map((t) => [t.id, statusOf(t)]));
}

export interface PlanContext {
  /** Resolve a card's `assignee` (id or display name) to a LIVE agent id, or null. */
  resolveLive: (assignee: string) => string | null;
  /** Whether the harness may spawn workers right now (operator toggle). */
  maySpawn: boolean;
}

/**
 * Decide what the harness should do for every card that is ready to move.
 * Idempotent over the same ledger: a card the harness already dispatched
 * (`dispatchedAt` set) or that is already `doing`/`done` yields nothing.
 */
export function planFlow(tasks: FlowTask[], ctx: PlanContext): FlowAction[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const actions: FlowAction[] = [];

  for (const task of tasks) {
    const status = statusOf(task);
    if (status === 'done' || status === 'doing') continue;
    if (!depsSatisfied(task, byId)) continue;
    if (status === 'blocked' && hasOpenHumanAsk(task)) continue;

    const chained = depsOf(task).length > 0;
    const wantsAuto = !task.dispatchedAt && (chained || task.autoDispatch === true);

    if (status === 'blocked') actions.push({ kind: 'unblock', id: task.id });
    if (!wantsAuto) continue;

    const assignee = typeof task.assignee === 'string' ? task.assignee.trim() : '';
    const live = assignee ? ctx.resolveLive(assignee) : null;
    if (live) { actions.push({ kind: 'dispatch', id: task.id, agentId: live }); continue; }

    if (task.spawn && typeof task.spawn.cwd === 'string' && task.spawn.cwd.trim()) {
      if (ctx.maySpawn) actions.push({ kind: 'spawn', id: task.id, spawn: task.spawn });
      else actions.push({ kind: 'stranded', id: task.id, reason: 'needs a new worker but orchestrator spawning is switched off in Settings → Autonomy & Budgets' });
      continue;
    }

    if (assignee) actions.push({ kind: 'stranded', id: task.id, reason: `assignee "${assignee}" is not on the floor` });
    else if (chained) actions.push({ kind: 'stranded', id: task.id, reason: 'unblocked but has no assignee and no spawn spec' });
  }
  return actions;
}

/** The 4-part dispatch contract, with the card id so the worker closes its own card. */
export function buildCardDispatch(task: FlowTask, opts: { from: string; hiveRootHint?: string }): { subject: string; body: string } {
  const title = (task.title ?? task.id).trim();
  const description = (task.description ?? '').trim();
  const deps = depsOf(task);
  const lines = [
    `OBJECTIVE: ${title}${description ? `\n${description}` : ''}`,
    `CONTEXT: kanban card \`${task.id}\`${deps.length ? ` — unblocked because ${deps.map((d) => `\`${d}\``).join(', ')} finished; read those cards' \`result\` fields in tasks.json before starting` : ''}. Dispatched automatically by the harness on behalf of ${opts.from}.`,
    'CONSTRAINTS: work autonomously; respect the guardrails; keep the card\'s status accurate (set it to "doing" now).',
    `DONE WHEN: in tasks.json set card \`${task.id}\` to "status": "done" with a short, concrete "result" (what changed, where, how to verify) — THEN send ONE outbox message to god with "act": "done". The result unblocks the next card, so write it for the agent who picks that up.`
  ];
  return { subject: `[card ${task.id}] ${title.slice(0, 70)}`, body: lines.join('\n') };
}

/** Sliding-window spawn rate limit. Returns the pruned window and whether one more spawn fits. */
export function spawnWindow(stamps: number[], now: number, max: number, windowMs: number): { stamps: number[]; allowed: boolean } {
  const kept = stamps.filter((t) => now - t < windowMs);
  return { stamps: kept, allowed: max <= 0 || kept.length < max };
}

/** Cards still owned by an agent — used to keep an ephemeral worker alive for its next card. */
export function pendingCardsFor(agentId: string, tasks: FlowTask[]): FlowTask[] {
  return tasks.filter((t) => t.assignee === agentId && (statusOf(t) === 'todo' || statusOf(t) === 'doing'));
}
