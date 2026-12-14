/**
 * CommandPalette — ⌘K / Ctrl+K from anywhere.
 *
 *   type a name      → jump to that agent
 *   type a file name → open it in the editor
 *   type anything    → send it as a message (to the selected agent or the
 *                      Legend); "@core fix the header" sends to core.
 *
 * Views (Flow, Cards, …) are switched through the `apex:view` window event
 * that ApexWorkspace listens for, since that state lives there.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore, type Agent } from '@/store/store';
import { SpritePortrait } from '@/components/SpritePortrait';

const UI = 'var(--apex-font-ui)';
const MONO = 'var(--apex-font-mono)';
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'out', '.next', '.vite', 'coverage', '.turbo', '.cache', 'hive', '.claude', '__pycache__', '.venv', 'venv', 'target']);
const MAX_FILES = 4000;
const VIEWS = ['Flow', 'Cards', 'Plan', 'History', 'Preview'] as const;

type Item =
  | { kind: 'send'; key: string; agent: Agent; text: string }
  | { kind: 'agent'; key: string; agent: Agent }
  | { kind: 'view'; key: string; view: (typeof VIEWS)[number] }
  | { kind: 'file'; key: string; rel: string; root: string };

/** Subsequence match; higher is better, -1 = no match. Rewards consecutive
 *  letters and hits at the start of the name or of a path segment. */
function score(query: string, text: string): number {
  if (!query) return 0;
  const q = query.toLowerCase(), t = text.toLowerCase();
  const idx = t.indexOf(q);
  if (idx >= 0) return 1000 - idx - (t.length - q.length) * 0.5 + (idx === 0 || '/._- '.includes(t[idx - 1]) ? 200 : 0);
  let s = 0, run = 0, ti = 0;
  for (const ch of q) {
    const at = t.indexOf(ch, ti);
    if (at < 0) return -1;
    run = at === ti ? run + 1 : 0;
    s += 10 + run * 5 + (at === 0 || '/._- '.includes(t[at - 1]) ? 15 : 0);
    ti = at + 1;
  }
  return s - t.length * 0.2;
}

const fileCache = new Map<string, string[]>();

async function walk(root: string): Promise<string[]> {
  const hit = fileCache.get(root);
  if (hit) return hit;
  const out: string[] = [];
  const queue: string[] = [''];
  while (queue.length && out.length < MAX_FILES) {
    const rel = queue.shift()!;
    const res = await window.apex.listDir(root, rel).catch(() => null);
    if (!res || !res.ok) continue;
    for (const e of res.entries) {
      if (e.name.startsWith('.') && e.name !== '.env.example') continue;
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDir) { if (!SKIP.has(e.name) && p.split('/').length < 9) queue.push(p); }
      else out.push(p);
    }
  }
  fileCache.set(root, out);
  // Files change as agents work: forget the list after a while.
  setTimeout(() => fileCache.delete(root), 30_000);
  return out;
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [files, setFiles] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const agents = useStore((s) => s.agents);
  const selectedId = useStore((s) => s.selectedId);

  const god = agents.find((a) => a.isGod);
  const selected = agents.find((a) => a.id === selectedId) ?? god;
  const root = god?.cwd ?? selected?.cwd ?? '';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        e.stopPropagation();
        setOpen((o) => !o);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('apex:palette', onOpen);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('apex:palette', onOpen); };
  }, []);

  useEffect(() => {
    if (!open) return;
    setQ(''); setActive(0);
    requestAnimationFrame(() => inputRef.current?.focus());
    if (root) void walk(root).then(setFiles);
  }, [open, root]);

  const items = useMemo<Item[]>(() => {
    const live = agents.filter((a) => !a.archived);
    const text = q.trim();
    // "@name message" targets that agent.
    const at = /^@(\S+)\s+([\s\S]+)$/.exec(text);
    const atAgent = at ? live.find((a) => a.name.toLowerCase() === at[1].toLowerCase() || a.name.toLowerCase().startsWith(at[1].toLowerCase())) : undefined;

    const agentHits = live
      .map((a) => ({ a, s: text ? Math.max(score(text, a.name), score(text, a.description ?? '') - 300) : 1 }))
      .filter((x) => x.s >= 0)
      .sort((x, y) => y.s - x.s)
      .slice(0, 6)
      .map<Item>(({ a }) => ({ kind: 'agent', key: `a:${a.id}`, agent: a }));
    const viewHits = (text ? VIEWS.filter((v) => score(text, v) >= 0 && score(text, v) > 50) : [])
      .map<Item>((v) => ({ kind: 'view', key: `v:${v}`, view: v }));
    const fileHits = text && !at
      ? (() => {
          const scored = files.map((f) => { const n = score(text, f.split('/').pop()!); return { f, s: Math.max(n < 0 ? -1 : n + 100, score(text, f)) }; }).filter((x) => x.s >= 0);
          // Exact substring hits beat loose letter-by-letter ones: show only those when there are any.
          const exact = scored.filter((x) => x.f.toLowerCase().includes(text.toLowerCase()));
          return (exact.length ? exact : scored).sort((x, y) => y.s - x.s).slice(0, 8)
            .map<Item>(({ f }) => ({ kind: 'file', key: `f:${f}`, rel: f, root }));
        })()
      : [];

    const send: Item[] = [];
    if (atAgent) send.push({ kind: 'send', key: `s:${atAgent.id}`, agent: atAgent, text: at![2] });
    else if (text) {
      if (selected) send.push({ kind: 'send', key: `s:${selected.id}`, agent: selected, text });
      if (god && selected && god.id !== selected.id) send.push({ kind: 'send', key: `s:${god.id}`, agent: god, text });
    }
    // A sentence reads as a message; a word reads as a search.
    const looksLikeMessage = !!atAgent || /\s/.test(text) && !agentHits.length && !fileHits.length || text.split(/\s+/).length >= 3;
    return looksLikeMessage
      ? [...send, ...agentHits, ...viewHits, ...fileHits]
      : [...agentHits, ...viewHits, ...fileHits, ...send];
  }, [q, agents, files, selected, god, root]);

  useEffect(() => { setActive(0); }, [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const close = () => setOpen(false);
  const run = (it: Item | undefined) => {
    if (!it) return;
    const st = useStore.getState();
    if (it.kind === 'agent') st.select(it.agent.id);
    else if (it.kind === 'view') window.dispatchEvent(new CustomEvent('apex:view', { detail: it.view.toLowerCase() }));
    else if (it.kind === 'file') st.openFileInIde(`${it.root}/${it.rel}`);
    else if (it.kind === 'send') {
      st.enqueueMessage(it.agent.id, it.text);
      st.select(it.agent.id);
      void window.apex.trackMessageSent('composer');
    }
    close();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(items.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); run(items[active]); }
  };

  let lastGroup = '';
  const groupOf = (it: Item) => ({ send: 'Send message', agent: 'Agents', view: 'Views', file: 'Files' })[it.kind];

  return (
    <div onMouseDown={close} style={{
      position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', justifyContent: 'center', alignItems: 'flex-start',
      paddingTop: '14vh', background: 'color-mix(in srgb, var(--apex-ink-900) 22%, transparent)', backdropFilter: 'blur(2px)',
    }}>
      <div onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-label="Command palette" style={{
        width: 'min(640px, 92vw)', maxHeight: '62vh', display: 'flex', flexDirection: 'column', overflow: 'hidden',
        background: 'var(--apex-cream-100)', borderRadius: 14, border: '1px solid var(--apex-cream-300)',
        boxShadow: '0 24px 64px rgba(10,14,22,.28), 0 2px 8px rgba(10,14,22,.12)', fontFamily: UI,
        animation: 'apex-palette-in 140ms cubic-bezier(.23,1,.32,1)',
      }}>
        <style>{'@keyframes apex-palette-in { from { opacity: 0; transform: translateY(-6px) scale(.985); } }'}</style>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: '1px solid var(--apex-cream-300)' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--apex-ink-500)" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input
            ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
            placeholder={`Jump to an agent or file, or message ${selected?.name ?? 'the Legend'}…`}
            spellCheck={false}
            style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', color: 'var(--apex-ink-900)', fontFamily: UI, fontSize: 15 }}
          />
          <kbd style={kbd}>esc</kbd>
        </div>
        <div ref={listRef} style={{ overflow: 'auto', padding: 6 }}>
          {items.length === 0 && (
            <div style={{ padding: '18px 12px', fontSize: 13, color: 'var(--apex-ink-500)' }}>
              {q ? 'Nothing matches.' : 'No agents yet.'}
            </div>
          )}
          {items.map((it, i) => {
            const g = groupOf(it);
            const head = g !== lastGroup ? (lastGroup = g, g) : null;
            const on = i === active;
            return (
              <div key={it.key}>
                {head && <div style={{ padding: '8px 10px 4px', fontSize: 11, fontWeight: 600, color: 'var(--apex-ink-500)' }}>{head}</div>}
                <div data-idx={i} onMouseMove={() => setActive(i)} onClick={() => run(it)} style={{
                  display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 9, cursor: 'pointer',
                  background: on ? 'var(--apex-cream-200)' : 'transparent', minWidth: 0,
                }}>
                  <Row it={it} />
                  {on && <span style={{ marginLeft: 'auto', flexShrink: 0, fontSize: 11, color: 'var(--apex-ink-500)' }}>{verb(it)} ↵</span>}
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', gap: 14, padding: '8px 14px', borderTop: '1px solid var(--apex-cream-300)', fontSize: 11, color: 'var(--apex-ink-500)' }}>
          <span><kbd style={kbd}>↑↓</kbd> move</span>
          <span><kbd style={kbd}>↵</kbd> open</span>
          <span><kbd style={kbd}>@name</kbd> message someone</span>
        </div>
      </div>
    </div>
  );
}

function verb(it: Item): string {
  return it.kind === 'send' ? 'Send' : it.kind === 'file' ? 'Open' : it.kind === 'view' ? 'Show' : 'Go to';
}

function Row({ it }: { it: Item }) {
  if (it.kind === 'agent' || it.kind === 'send') {
    const a = it.agent;
    return (
      <>
        <SpritePortrait character={a.isGod ? 'legend' : a.character} scale={1} status={a.status} roleHint={`${a.name}\n${a.description ?? ''}`} />
        {it.kind === 'send' ? (
          <span style={{ minWidth: 0, fontSize: 13.5, color: 'var(--apex-ink-900)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <span style={{ color: 'var(--apex-ink-500)' }}>To {a.name}: </span>{it.text}
          </span>
        ) : (
          <span style={{ minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 8, overflow: 'hidden' }}>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--apex-ink-900)' }}>{a.name}</span>
            <span style={{ fontSize: 12, color: 'var(--apex-ink-500)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {a.isGod ? 'Legend · orchestrator' : a.status}
            </span>
          </span>
        )}
      </>
    );
  }
  if (it.kind === 'view') {
    return (
      <>
        <span style={iconBox}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 9h18" /></svg>
        </span>
        <span style={{ fontSize: 13.5, color: 'var(--apex-ink-900)' }}>{it.view} view</span>
      </>
    );
  }
  const name = it.rel.split('/').pop()!;
  const dir = it.rel.slice(0, -name.length).replace(/\/$/, '');
  return (
    <>
      <span style={iconBox}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></svg>
      </span>
      <span style={{ minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 8, overflow: 'hidden' }}>
        <span style={{ fontSize: 13.5, color: 'var(--apex-ink-900)', whiteSpace: 'nowrap' }}>{name}</span>
        {dir && <span style={{ fontFamily: MONO, fontSize: 11.5, color: 'var(--apex-ink-500)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{dir}</span>}
      </span>
    </>
  );
}

const kbd: React.CSSProperties = {
  fontFamily: 'var(--apex-font-mono)', fontSize: 10.5, padding: '1px 5px', borderRadius: 4,
  background: 'var(--apex-cream-200)', color: 'var(--apex-ink-600)', border: '1px solid var(--apex-cream-300)',
};
const iconBox: React.CSSProperties = {
  width: 24, height: 24, flexShrink: 0, borderRadius: 6, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  background: 'var(--apex-cream-200)', color: 'var(--apex-ink-600)',
};
