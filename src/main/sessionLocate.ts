/**
 * Find an agent's Claude Code transcript.
 *
 * The registry records each agent's session id, but it can go stale: after a
 * restart or a /clear the agent runs under a new session and the old id
 * points at a file that no longer exists. Agents in one project share a
 * transcript folder, so the folder alone doesn't say whose file is whose.
 * When the recorded id misses, the transcript is recognised by what only that
 * agent's session contains: the Legend's orientation prompt, or an Anchor's
 * own inbox path (every inbox nudge names it).
 */
import { existsSync, openSync, readSync, closeSync, readdirSync, statSync, readFileSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { projectDir } from './transcript';

const HEAD_BYTES = 256 * 1024;

// ─── the ledger: every session Apex has seen each agent use ────────────────
// A session you start yourself (typing to an Anchor) carries none of the
// markers below, so the only sure record of whose it is is the hook that
// reported it. Kept in <hive>/sessions.json: { agentId: [sessionId, …] }.
let ledgerRoot: () => string | null = () => null;
export function setSessionLedgerRoot(get: () => string | null): void { ledgerRoot = get; }

function readLedger(): Record<string, string[]> {
  const root = ledgerRoot();
  if (!root) return {};
  try { return JSON.parse(readFileSync(join(root, 'sessions.json'), 'utf8')) as Record<string, string[]>; } catch { return {}; }
}
export function rememberSession(agentId: string, transcriptPath: string): void {
  const root = ledgerRoot();
  if (!root || !existsSync(root)) return;
  const id = basename(transcriptPath, '.jsonl');
  const ledger = readLedger();
  const list = ledger[agentId] ?? [];
  if (list.includes(id)) return;
  ledger[agentId] = [...list, id];
  try { writeFileSync(join(root, 'sessions.json'), `${JSON.stringify(ledger, null, 2)}\n`); } catch { /* best effort */ }
}
const heads = new Map<string, string>();

function head(path: string): string {
  const hit = heads.get(path);
  if (hit !== undefined && hit.length >= HEAD_BYTES - 1) return hit;
  let s = '';
  try {
    const fd = openSync(path, 'r');
    try {
      const buf = Buffer.alloc(HEAD_BYTES);
      const n = readSync(fd, buf, 0, HEAD_BYTES, 0);
      s = buf.subarray(0, n).toString('utf8');
    } finally { closeSync(fd); }
  } catch { /* unreadable */ }
  heads.set(path, s);
  return s;
}

export interface SessionRef { path: string; sessionId: string }

export function resolveSession(agentId: string, rec: { cwd?: string; sessionId?: string; isGod?: boolean } | undefined): SessionRef | null {
  if (!rec?.cwd) return null;
  const dir = projectDir(rec.cwd);
  if (rec.sessionId) {
    const p = join(dir, `${rec.sessionId}.jsonl`);
    if (existsSync(p)) return { path: p, sessionId: rec.sessionId };
  }
  let files: { p: string; m: number }[];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith('.jsonl'))
      .map((f) => { const p = join(dir, f); return { p, m: statSync(p).mtimeMs }; })
      .sort((a, b) => b.m - a.m);
  } catch { return null; }
  const isGod = agentId === 'god' || rec.isGod === true;
  const mark = isGod ? /online as Legend|orchestrator \(god\)/ : null;
  const inbox = `hive/agents/${agentId}/inbox`;
  for (const { p } of files) {
    const h = head(p);
    const firstUser = h.split('\n').find((l) => l.includes('"type":"user"')) ?? '';
    if (mark ? mark.test(firstUser) : h.includes(inbox)) {
      return { path: p, sessionId: basename(p, '.jsonl') };
    }
  }
  return null;
}

/** Every transcript that belongs to this agent (it may have had several sessions), oldest first. */
export function resolveSessions(agentId: string, rec: { cwd?: string; sessionId?: string; isGod?: boolean } | undefined): SessionRef[] {
  if (!rec?.cwd) return [];
  const dir = projectDir(rec.cwd);
  let files: { p: string; m: number }[];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith('.jsonl'))
      .map((f) => { const p = join(dir, f); return { p, m: statSync(p).mtimeMs }; })
      .sort((a, b) => a.m - b.m);
  } catch { return []; }
  const isGod = agentId === 'god' || rec.isGod === true;
  const inbox = `hive/agents/${agentId}/inbox`;
  const known = new Set(readLedger()[agentId] ?? []);
  const out: SessionRef[] = [];
  for (const { p } of files) {
    const id = basename(p, '.jsonl');
    const h = head(p);
    const firstUser = h.split('\n').find((l) => l.includes('"type":"user"')) ?? '';
    const mine = id === rec.sessionId || known.has(id) || (isGod ? /online as Legend|orchestrator \(god\)/.test(firstUser) : h.includes(inbox));
    if (mine) out.push({ path: p, sessionId: id });
  }
  return out;
}
