/**
 * ChatView — an agent's conversation as a readable chat.
 *
 * Built for the person using Apex: your messages on the right, and the answer
 * to each on the left. What the agent did on the way (tool calls and its
 * in-between remarks) folds into one compact "steps" block you can expand.
 * Prompts Apex itself sends the agent are left out (main/chatTranscript.ts).
 *
 * Data: `hive:agentChat` (main/chatTranscript.ts), polled every 2.5s. Sending
 * still goes through the normal message queue (the composer under this view),
 * so nothing about delivery changes — this is a better way to READ.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Agent } from '@/store/store';
import { MarkdownPreview } from '@/markdown/MarkdownPreview';
import { SpritePortrait } from '@/components/SpritePortrait';

const UI = 'var(--apex-font-ui)';
const MONO = 'var(--apex-font-mono)';
const POLL_MS = 2500;
const ACTIVE = new Set(['working', 'thinking', 'typing', 'compacting', 'looping']);

type ChatItem = Awaited<ReturnType<Window['apex']['hiveAgentChat']>>['items'][number];

type Block =
  | { kind: 'user' | 'assistant' | 'system'; text: string; ts: number; key: string }
  | { kind: 'steps'; steps: { name: string; summary: string }[]; ts: number; key: string };

function group(items: ChatItem[]): Block[] {
  const out: Block[] = [];
  items.forEach((it, i) => {
    // Tool calls and in-between remarks are the agent's working, not its answer.
    const step = it.kind === 'tool' ? { name: it.name, summary: it.summary }
      : it.kind === 'assistant' && it.interim ? { name: 'Note', summary: it.text.split('\n').find((l) => l.trim()) ?? '' }
      : null;
    if (step) {
      const last = out[out.length - 1];
      if (last?.kind === 'steps') last.steps.push(step);
      else out.push({ kind: 'steps', steps: [step], ts: it.ts, key: `s${i}` });
    } else if (it.kind !== 'tool') {
      out.push({ kind: it.kind, text: it.text, ts: it.ts, key: `${it.kind}${i}` });
    }
  });
  return out;
}

function time(ts: number): string {
  return ts ? new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
}

const STEP_VERB: Record<string, string> = {
  Bash: 'Ran', Read: 'Read', Write: 'Wrote', Edit: 'Edited', MultiEdit: 'Edited', Glob: 'Searched files',
  Note: 'Noted', Grep: 'Searched', WebFetch: 'Fetched', WebSearch: 'Searched the web', TodoWrite: 'Planned', Task: 'Delegated', Agent: 'Delegated',
};

function Steps({ steps }: { steps: { name: string; summary: string }[] }) {
  const [open, setOpen] = useState(false);
  const work = steps.filter((s) => s.name !== 'Note');
  if (!work.length && !steps.length) return null;
  const edits = steps.filter((s) => /^(Write|Edit|MultiEdit)$/.test(s.name)).length;
  const runs = steps.filter((s) => s.name === 'Bash').length;
  const label = [
    `${work.length || steps.length} step${(work.length || steps.length) === 1 ? '' : 's'}`,
    edits ? `${edits} file${edits === 1 ? '' : 's'} changed` : '',
    runs ? `${runs} command${runs === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join(' · ');
  return (
    <div style={{ marginLeft: 34, maxWidth: 'calc(100% - 34px)' }}>
      <button onClick={() => setOpen((o) => !o)} style={{
        display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px', border: 'none', cursor: 'pointer',
        borderRadius: 'var(--apex-radius-full)', background: 'var(--apex-cream-200)', color: 'var(--apex-ink-600)',
        fontFamily: UI, fontSize: 11.5, fontWeight: 500,
      }}>
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"
          style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform 160ms cubic-bezier(.23,1,.32,1)' }}>
          <path d="m9 6 6 6-6 6" />
        </svg>
        {label}
      </button>
      {open && (
        <div style={{
          marginTop: 6, padding: '6px 10px', borderRadius: 'var(--apex-radius-md)', background: 'var(--apex-paper-100)',
          boxShadow: 'var(--apex-shadow-sm)', display: 'flex', flexDirection: 'column', gap: 3,
        }}>
          {steps.map((s, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, fontFamily: MONO, fontSize: 11.5, lineHeight: '18px', minWidth: 0 }}>
              <span style={{ color: 'var(--apex-lemon)', flexShrink: 0, minWidth: 64 }}>{STEP_VERB[s.name] ?? s.name}</span>
              <span style={{ color: 'var(--apex-ink-700)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s.summary}>{s.summary}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ChatView({ agent }: { agent: Agent }) {
  const [items, setItems] = useState<ChatItem[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    let alive = true;
    setLoaded(false);
    const load = () => window.apex.hiveAgentChat(agent.id).then((r) => {
      if (!alive) return;
      setItems(r.items as ChatItem[]);
      setNote(r.supported ? (r.items.length ? null : r.reason ?? null) : r.reason ?? 'Chat view is not available for this agent.');
      setLoaded(true);
    }).catch(() => { /* keep last */ });
    void load();
    const t = window.setInterval(load, POLL_MS);
    return () => { alive = false; window.clearInterval(t); };
  }, [agent.id]);

  const blocks = useMemo(() => group(items), [items]);

  // Follow new messages only when already at the bottom (don't yank while reading).
  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [blocks.length, items.length]);

  const working = ACTIVE.has(agent.status);
  const character = agent.isGod ? 'legend' : agent.character;

  return (
    <div
      ref={scroller}
      onScroll={(e) => {
        const el = e.currentTarget;
        stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
      }}
      style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '14px 14px 8px', display: 'flex', flexDirection: 'column', gap: 12, background: 'var(--apex-cream-50)' }}
    >
      {!loaded && <div style={{ fontFamily: UI, fontSize: 13, color: 'var(--apex-ink-500)' }}>Loading conversation…</div>}
      {loaded && note && (
        <div style={{ margin: 'auto', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, maxWidth: 300 }}>
          <SpritePortrait character={character} scale={2.6} status={agent.status} roleHint={`${agent.name}\n${agent.description ?? ''}`} />
          <div style={{ fontFamily: UI, fontSize: 13, color: 'var(--apex-ink-500)', lineHeight: 1.5 }}>
            {note === 'No conversation yet.' ? `Say hello to ${agent.name} below — the conversation will show up here.` : note}
          </div>
        </div>
      )}
      {blocks.map((b) => {
        if (b.kind === 'system') {
          return (
            <div key={b.key} style={{ alignSelf: 'center', fontFamily: UI, fontSize: 11, color: 'var(--apex-ink-500)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--apex-ink-300)' }} />
              {b.text} <span style={{ fontFamily: MONO, color: 'var(--apex-ink-400)' }}>{time(b.ts)}</span>
            </div>
          );
        }
        if (b.kind === 'steps') return <Steps key={b.key} steps={b.steps} />;
        if (b.kind === 'user') {
          return (
            <div key={b.key} style={{ alignSelf: 'flex-end', maxWidth: '82%', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
              <div style={{
                padding: '8px 12px', borderRadius: '14px 14px 4px 14px', background: 'var(--apex-lemon)', color: 'var(--apex-on-accent)',
                fontFamily: UI, fontSize: 13.5, lineHeight: '20px', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                maxHeight: 260, overflow: 'auto',
              }}>{b.text}</div>
              <span style={{ fontFamily: MONO, fontSize: 10, color: 'var(--apex-ink-400)' }}>you · {time(b.ts)}</span>
            </div>
          );
        }
        return (
          <div key={b.key} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', maxWidth: '100%' }}>
            <div style={{ flexShrink: 0, width: 24, height: 24 }}>
              <SpritePortrait character={character} scale={1} roleHint={`${agent.name}\n${agent.description ?? ''}`} />
            </div>
            <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <div style={{
                padding: '6px 12px', borderRadius: '4px 14px 14px 14px', background: 'var(--apex-cream-100)', boxShadow: 'var(--apex-shadow-sm)',
                fontFamily: UI, fontSize: 13.5, lineHeight: '21px', color: 'var(--apex-ink-900)', overflowX: 'auto',
              }}>
                <MarkdownPreview source={b.text} variant="card" root={agent.cwd} />
              </div>
              <span style={{ fontFamily: MONO, fontSize: 10, color: 'var(--apex-ink-400)' }}>{agent.name} · {time(b.ts)}</span>
            </div>
          </div>
        );
      })}
      {working && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <SpritePortrait character={character} scale={1} status="working" roleHint={`${agent.name}\n${agent.description ?? ''}`} />
          <span className="apex-shimmer-text" style={{ fontFamily: UI, fontSize: 12.5, color: 'var(--apex-ink-500)' }}>
            {agent.isGod ? 'Legend is working…' : `${agent.name} is working…`}
          </span>
        </div>
      )}
    </div>
  );
}
