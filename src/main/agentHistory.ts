/**
 * Agent history — every agent ever created in a hive, reconstructed from the
 * files the hive already keeps (nothing new is recorded):
 *
 *   registry.json                  who exists (incl. archived), provider, status
 *   log.jsonl                      spawn / archive / message timestamps
 *   spawn-requests/{.done,.failed} the objective the Legend gave each worker
 *   agents/<id>/inbox{,/.done}     tasks sent TO the agent
 *   agents/<id>/outbox{,/.sent}    results the agent sent back
 *
 * Powers the History view's tree: You → Legend → the Anchors it spawned.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface HistoryMessage {
  id: string;
  from: string;
  to: string;
  act: string;
  subject: string;
  body: string;
  ts: number;
}

export interface HistoryNode {
  id: string;
  name: string;
  isGod: boolean;
  /** Agent id of whoever created/assigned this agent; 'you' for the Legend. */
  parentId: string;
  provider?: string;
  role?: string;
  archived: boolean;
  /** Registry status at read time (idle/working/...), if known. */
  status?: string;
  /** First spawn time seen in the log. */
  createdAt?: number;
  /** Time of its last 'done' (or failed) result, if any. */
  finishedAt?: number;
  /** Final outcome: done (sent act:done), failed (spawn failed / act:failed), or open. */
  outcome: 'done' | 'failed' | 'open';
  /** The objective from its spawn request, if it was spawned by the Legend. */
  objective?: string;
  /** Messages sent to it (tasks), oldest first. */
  tasks: HistoryMessage[];
  /** Messages it sent (results / questions), oldest first. */
  results: HistoryMessage[];
}

export interface AgentHistory {
  nodes: HistoryNode[];
  /** Spawn requests that failed before an agent existed. */
  failedSpawns: { name: string; objective: string; ts: number; reason?: string }[];
}

function readJson<T>(p: string): T | null {
  try { return JSON.parse(readFileSync(p, 'utf8')) as T; } catch { return null; }
}

function listJson(dir: string): string[] {
  if (!existsSync(dir)) return [];
  try { return readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => join(dir, f)); } catch { return []; }
}

interface RawMsg {
  id?: string; from?: string; to?: string | string[]; act?: string;
  subject?: string; body?: string; created_at?: string;
}

function toMsg(fp: string): HistoryMessage | null {
  const m = readJson<RawMsg>(fp);
  if (!m || typeof m !== 'object') return null;
  // File mtime is what the filesystem observed; agent-written created_at is
  // only a fallback (models round or invent it).
  let ts = NaN;
  try { ts = statSync(fp).mtimeMs; } catch { ts = Date.parse(m.created_at ?? ''); }
  return {
    id: String(m.id ?? fp),
    from: String(m.from ?? ''),
    to: Array.isArray(m.to) ? m.to.join(',') : String(m.to ?? ''),
    act: String(m.act ?? 'message'),
    subject: String(m.subject ?? ''),
    body: String(m.body ?? ''),
    ts: Number.isFinite(ts) ? ts : 0,
  };
}

const MAX_BODY = 20_000;
const clip = (s: string) => (s.length > MAX_BODY ? s.slice(0, MAX_BODY) + '\n…(truncated)' : s);

export function readAgentHistory(root: string | null): AgentHistory {
  const empty: AgentHistory = { nodes: [], failedSpawns: [] };
  if (!root || !existsSync(root)) return empty;

  const reg = readJson<{ godId?: string; agents?: Record<string, {
    id: string; name?: string; provider?: string; isGod?: boolean; role?: string;
    archived?: boolean; status?: string;
  }> }>(join(root, 'registry.json'));
  const godId = reg?.godId ?? 'god';
  const regAgents = reg?.agents ?? {};

  // Agent ids: registry ∪ agents/ dirs (an agent may be gone from one of them).
  const ids = new Set<string>(Object.keys(regAgents));
  try {
    for (const d of readdirSync(join(root, 'agents'))) {
      if (!d.startsWith('.')) ids.add(d);
    }
  } catch { /* no agents dir */ }

  // log.jsonl: first spawn per agent, archive flags.
  const created = new Map<string, number>();
  const logArchived = new Map<string, boolean>();
  try {
    const lines = readFileSync(join(root, 'log.jsonl'), 'utf8').split('\n');
    for (const line of lines) {
      if (!line) continue;
      let e: { ts?: number; kind?: string; agentId?: string; archived?: boolean };
      try { e = JSON.parse(line); } catch { continue; }
      if (!e.agentId || typeof e.ts !== 'number') continue;
      if (e.kind === 'spawn' && !created.has(e.agentId)) created.set(e.agentId, e.ts);
      if (e.kind === 'archive') logArchived.set(e.agentId, !!e.archived);
    }
  } catch { /* no log yet */ }

  // Spawn requests: objective by worker name.
  const objectives = new Map<string, { objective: string; ts: number }>();
  const failedSpawns: AgentHistory['failedSpawns'] = [];
  const sr = join(root, 'spawn-requests');
  for (const [dir, failed] of [[sr, false], [join(sr, '.done'), false], [join(sr, '.failed'), true]] as const) {
    for (const fp of listJson(dir)) {
      const r = readJson<{ name?: string; objective?: string; error?: string; reason?: string }>(fp);
      if (!r?.name) continue;
      let ts = 0;
      try { ts = statSync(fp).mtimeMs; } catch { /* ignore */ }
      if (failed) failedSpawns.push({ name: r.name, objective: clip(r.objective ?? ''), ts, reason: r.error ?? r.reason });
      else objectives.set(r.name, { objective: clip(r.objective ?? ''), ts });
    }
  }

  const nodes: HistoryNode[] = [];
  for (const id of ids) {
    const ra = regAgents[id];
    const base = join(root, 'agents', id);
    const tasks: HistoryMessage[] = [];
    const results: HistoryMessage[] = [];
    for (const dir of [join(base, 'inbox'), join(base, 'inbox', '.done')]) {
      for (const fp of listJson(dir)) { const m = toMsg(fp); if (m) tasks.push({ ...m, body: clip(m.body) }); }
    }
    for (const dir of [join(base, 'outbox'), join(base, 'outbox', '.sent')]) {
      for (const fp of listJson(dir)) { const m = toMsg(fp); if (m) results.push({ ...m, body: clip(m.body) }); }
    }
    tasks.sort((a, b) => a.ts - b.ts);
    results.sort((a, b) => a.ts - b.ts);

    const isGod = id === godId || !!ra?.isGod;
    const name = ra?.name ?? id.replace(/^worker-/, '');
    // Parent: whoever sent its first task (usually the Legend); the Legend's parent is you.
    const firstFromAgent = tasks.find((t) => t.from && t.from !== id && t.from !== 'human' && t.from !== 'user');
    const parentId = isGod ? 'you' : (firstFromAgent && ids.has(firstFromAgent.from) ? firstFromAgent.from : godId);

    const lastDone = [...results].reverse().find((r) => r.act === 'done');
    const lastFailed = [...results].reverse().find((r) => r.act === 'failed' || r.act === 'error');
    const outcome: HistoryNode['outcome'] = lastDone ? 'done' : lastFailed ? 'failed' : 'open';
    const obj = objectives.get(name);

    nodes.push({
      id, name, isGod, parentId,
      provider: ra?.provider,
      role: ra?.role ? clip(ra.role) : undefined,
      archived: ra?.archived ?? logArchived.get(id) ?? false,
      status: ra?.status,
      createdAt: created.get(id) ?? tasks[0]?.ts ?? obj?.ts,
      finishedAt: (lastDone ?? lastFailed)?.ts,
      outcome: isGod ? 'open' : outcome,
      objective: obj?.objective,
      tasks, results,
    });
  }

  nodes.sort((a, b) => (a.isGod ? -1 : b.isGod ? 1 : (a.createdAt ?? 0) - (b.createdAt ?? 0)));
  failedSpawns.sort((a, b) => a.ts - b.ts);
  return { nodes, failedSpawns };
}
