/**
 * Readable chat for an agent: its Claude Code session transcript reshaped into
 * chat items (your messages, the agent's replies, compact tool steps), so the
 * Chat tab can show the conversation as bubbles instead of raw terminal bytes.
 *
 * Source: ~/.claude/projects/<cwd-key>/<sessionId>.jsonl (Claude Code only;
 * other engines have no transcript we can read, and say so).
 */
import { existsSync, openSync, readSync, fstatSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { projectDir } from './transcript';
import { isInboxNudge } from '../shared/hiveNudge';

/**
 * `bg`: part of a turn Apex started (a task from the Legend, an inbox wake-up,
 * the Legend's orientation), not something you asked. The chat hides these by
 * default: you see your messages and the answers to them.
 * `interim`: a reply the agent wrote on the way, not the last one of its turn.
 */
export type ChatItem =
  | { kind: 'user'; text: string; ts: number; bg?: boolean }
  | { kind: 'assistant'; text: string; ts: number; bg?: boolean; interim?: boolean }
  | { kind: 'tool'; name: string; summary: string; ts: number; bg?: boolean }
  | { kind: 'system'; text: string; ts: number; bg?: boolean };

export interface AgentChat {
  supported: boolean;
  /** Why there is nothing to show (non-Claude engine, no session yet). */
  reason?: string;
  items: ChatItem[];
}

/** The first few KB of a file (where a session's start time is). */
function head(path: string): string {
  const fd = openSync(path, 'r');
  try { const buf = Buffer.alloc(8192); const n = readSync(fd, buf, 0, 8192, 0); return buf.subarray(0, n).toString('utf8'); } finally { closeSync(fd); }
}

/** Read at most the last `maxBytes` of a file (transcripts grow large). */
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

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function toolSummary(name: string, input: Record<string, unknown> | undefined): string {
  const i = input ?? {};
  const str = (k: string) => (typeof i[k] === 'string' ? (i[k] as string) : '');
  switch (name) {
    case 'Bash': return str('description') || clip(str('command'), 140);
    case 'Read': case 'Write': case 'Edit': case 'MultiEdit': case 'NotebookEdit':
      return str('file_path') || str('notebook_path');
    case 'Glob': case 'Grep': return str('pattern');
    case 'WebFetch': return str('url');
    case 'WebSearch': return str('query');
    case 'Task': case 'Agent': return str('description');
    case 'TodoWrite': return 'Updated the task list';
    default: return clip(str('description') || str('command') || str('file_path') || str('query') || '', 140);
  }
}

/** What Apex itself typed into the agent, as a short label; undefined = you wrote it. */
function apexPrompt(text: string): string | undefined {
  if (isInboxNudge(text)) return 'New messages in its inbox';
  if (/^\[AUTONOMOUS WORKER TASK/i.test(text)) return 'Task from the Legend';
  if (/^You're online as /i.test(text)) return 'Started up';
  if (/^ENRICH TASK:/i.test(text)) return 'Request to prepare';
  if (/^\[(task flow|circuit breaker|hive)\b/i.test(text) || /^Circuit breaker:/i.test(text)) return 'Note from Apex';
  return undefined;
}

/** Point & edit sends the element's details along; in chat, show just your ask. */
function yourText(text: string): string {
  const m = /^Change request from the live preview:\s*(.+)/.exec(text);
  if (!m) return text;
  const el = /Its text: "([^"\n]{1,60})/.exec(text)?.[1];
  return `${m[1].trim()}${el ? ` (on "${el}")` : ''}`;
}

export function readAgentChat(opts: {
  transcriptPath?: string | null; cwd?: string; sessionId?: string; provider?: string; limit?: number;
  /** Every session of this agent, oldest first (a restart starts a new one). */
  paths?: string[];
}): AgentChat {
  if (opts.provider && opts.provider !== 'claude') {
    return { supported: false, reason: `Readable chat is available for Claude Code agents. This agent runs on ${opts.provider} — use the terminal tab.`, items: [] };
  }
  const paths = [...(opts.paths ?? [])];
  let path = opts.transcriptPath ?? null;
  if ((!path || !existsSync(path)) && opts.cwd && opts.sessionId) path = join(projectDir(opts.cwd), `${opts.sessionId}.jsonl`);
  if (path && existsSync(path) && !paths.includes(path)) paths.push(path);
  if (!paths.length) return { supported: true, reason: 'No conversation yet.', items: [] };

  const items: ChatItem[] = [];
  let text: string;
  // Sessions in the order they started (file times change when a session is resumed).
  const started = (p: string) => { try { return Date.parse(/"timestamp":"([^"]+)"/.exec(head(p))?.[1] ?? '') || 0; } catch { return 0; } };
  paths.sort((a, b) => started(a) - started(b));
  try { text = paths.map((p) => tail(p, 4 * 1024 * 1024)).join('\n'); } catch { return { supported: true, reason: 'Could not read the transcript.', items: [] }; }
  let bg = false;          // is the current turn one Apex started?
  let quiet = false;       // start-up chatter: nothing in it is for you
  let lastReply = -1;      // index of the newest assistant text in this turn
  const closeTurn = () => { lastReply = -1; };
  for (const line of text.split('\n')) {
    if (!line) continue;
    let e: { type?: string; timestamp?: string; isMeta?: boolean; isSidechain?: boolean; message?: { content?: unknown } };
    try { e = JSON.parse(line); } catch { continue; }
    if ((e.type !== 'user' && e.type !== 'assistant') || e.isSidechain) continue;
    const ts = Date.parse(e.timestamp ?? '') || 0;
    const content = e.message?.content;
    if (e.type === 'user') {
      if (e.isMeta) continue;
      const parts = typeof content === 'string' ? [content]
        : Array.isArray(content) ? content.filter((c) => c?.type === 'text').map((c) => String(c.text ?? '')) : [];
      for (const p of parts) {
        const t = p.replace(/<\/?pasted_content[^>]*>/g, '').trim();
        if (!t || /^\s*<(command-|local-command|system-reminder)/.test(t)) continue; // CLI plumbing
        closeTurn();
        const label = apexPrompt(t);
        bg = label !== undefined;
        quiet = label === 'Started up';
        // Of Apex's own prompts only "a task arrived" is worth a line in your
        // chat; inbox wake-ups and start-up orientation are plumbing.
        if (!bg) items.push({ kind: 'user', text: yourText(t), ts });
        else if (label === 'Task from the Legend') items.push({ kind: 'system', text: label, ts, bg: true });
      }
    } else if (Array.isArray(content) && !quiet) {
      for (const c of content) {
        if (c?.type === 'text' && typeof c.text === 'string' && c.text.trim()) {
          // The previous reply in this turn turns out not to be the last one.
          if (lastReply >= 0) (items[lastReply] as { interim?: boolean }).interim = true;
          lastReply = items.length;
          items.push({ kind: 'assistant', text: c.text.trim(), ts, ...(bg ? { bg: true } : {}) });
        } else if (c?.type === 'tool_use') {
          items.push({ kind: 'tool', name: String(c.name ?? 'tool'), summary: toolSummary(String(c.name ?? ''), c.input), ts, ...(bg ? { bg: true } : {}) });
        }
      }
    }
  }
  const limit = opts.limit ?? 300;
  return { supported: true, items: items.slice(-limit) };
}
