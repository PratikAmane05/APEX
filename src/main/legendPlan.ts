/**
 * The Legend's plan, for the Plan view.
 *
 * Read from the Legend's Claude Code transcript:
 *   - requests: what you asked it (your messages, newest last), so the plan
 *     has a goal at the top;
 *   - todos: its latest TodoWrite checklist, if it keeps one (it is told to).
 * The renderer adds one step per Anchor from the history (agentHistory.ts),
 * ticked off as each reports back.
 */
import { existsSync, openSync, readSync, fstatSync, closeSync } from 'node:fs';
import { resolveSessions } from './sessionLocate';
import { isInboxNudge } from '../shared/hiveNudge';

export interface PlanTodo { text: string; status: 'pending' | 'in_progress' | 'completed' }
export interface LegendPlan {
  requests: { text: string; ts: number }[];
  todos: PlanTodo[];
  todosAt: number;
}

function tail(path: string, maxBytes: number): string {
  const fd = openSync(path, 'r');
  try {
    const size = fstatSync(fd).size;
    const start = Math.max(0, size - maxBytes);
    const buf = Buffer.alloc(size - start);
    readSync(fd, buf, 0, buf.length, start);
    const s = buf.toString('utf8');
    return start > 0 ? s.slice(s.indexOf('\n') + 1) : s;
  } finally { closeSync(fd); }
}

const isApexText = (t: string) =>
  isInboxNudge(t) || /^\s*<(command-|local-command|system-reminder)/.test(t) || /^You're online as Legend/i.test(t);

export function readLegendPlan(opts: { transcriptPath?: string | null; cwd?: string; sessionId?: string }): LegendPlan {
  const plan: LegendPlan = { requests: [], todos: [], todosAt: 0 };
  // Every Legend session, oldest first: a restart starts a new one, and the
  // goal you set before it still counts.
  const paths = resolveSessions('god', { cwd: opts.cwd, sessionId: opts.sessionId, isGod: true }).map((s) => s.path);
  if (opts.transcriptPath && existsSync(opts.transcriptPath) && !paths.includes(opts.transcriptPath)) paths.push(opts.transcriptPath);
  let text = '';
  for (const p of paths) { try { text += `${tail(p, 4 * 1024 * 1024)}\n`; } catch { /* unreadable */ } }
  if (!text) return plan;

  // Claude Code's newer task tools (TaskCreate/TaskUpdate) are folded in too.
  const tasks = new Map<string, PlanTodo>();
  for (const line of text.split('\n')) {
    if (!line) continue;
    let e: { type?: string; timestamp?: string; isMeta?: boolean; isSidechain?: boolean; message?: { content?: unknown } };
    try { e = JSON.parse(line); } catch { continue; }
    if (e.isSidechain) continue;
    const ts = Date.parse(e.timestamp ?? '') || 0;
    const content = e.message?.content;
    if (e.type === 'user' && !e.isMeta) {
      const parts = typeof content === 'string' ? [content]
        : Array.isArray(content) ? content.filter((c) => c?.type === 'text').map((c) => String(c.text ?? '')) : [];
      for (const p of parts) {
        const t = p.replace(/<\/?pasted_content[^>]*>/g, '').trim();
        if (t && !isApexText(t)) plan.requests.push({ text: t.length > 600 ? `${t.slice(0, 599)}…` : t, ts });
      }
    } else if (e.type === 'assistant' && Array.isArray(content)) {
      for (const c of content) {
        if (c?.type !== 'tool_use') continue;
        const input = (c.input ?? {}) as Record<string, unknown>;
        if (c.name === 'TodoWrite' && Array.isArray(input.todos)) {
          plan.todos = (input.todos as Record<string, unknown>[]).map((t) => ({
            text: String(t.content ?? t.activeForm ?? ''),
            status: (t.status === 'completed' || t.status === 'in_progress' ? t.status : 'pending') as PlanTodo['status'],
          })).filter((t) => t.text);
          plan.todosAt = ts;
        } else if (c.name === 'TaskCreate' && typeof input.subject === 'string') {
          tasks.set(String(tasks.size + 1), { text: input.subject, status: 'pending' });
          plan.todosAt = ts;
        } else if (c.name === 'TaskUpdate' && input.taskId != null) {
          const t = tasks.get(String(input.taskId));
          if (t && (input.status === 'completed' || input.status === 'in_progress' || input.status === 'pending')) t.status = input.status;
          plan.todosAt = ts;
        }
      }
    }
  }
  if (!plan.todos.length && tasks.size) plan.todos = [...tasks.values()];
  plan.requests = plan.requests.slice(-10);
  return plan;
}
