/**
 * HistoryTree — every agent ever created in this project, as a tree:
 * You → Legend → the Anchors it spawned (including finished / removed ones).
 *
 * Left: the tree, one row per agent with its robot, outcome, duration and task.
 * Right: the selected agent's task and every result it sent back, rendered as
 * markdown so it reads like a report rather than a terminal log.
 *
 * Data comes from `hive:history` (main/agentHistory.ts), polled every 5s; live
 * agents are merged in from the store for model + current status.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStore, type Agent } from '@/store/store';
import { SpritePortrait } from '@/components/SpritePortrait';
import { AGENT_CAST, type AgentCharacterName } from '@/scene/office/cast';
import { MarkdownPreview } from '@/markdown/MarkdownPreview';
import { formatTask } from '@/scene/taskFormat';
import { useRunCosts, money, budgetTone } from '@/components/CostMeter';
import type { MascotState } from '@/components/mascot';
import type { AgentHistory, HistoryNode, HistoryMessage } from '../../../main/agentHistory';

const UI = 'var(--apex-font-ui)';
const MONO = 'var(--apex-font-mono)';
const POLL_MS = 5000;
const ACTIVE = new Set(['working', 'thinking', 'typing', 'compacting', 'looping']);

type Outcome = 'working' | 'done' | 'failed' | 'idle' | 'removed';

function outcomeOf(n: HistoryNode, live: Agent | undefined): Outcome {
  if (live && ACTIVE.has(live.status)) return 'working';
  if (n.outcome === 'failed') return 'failed';
  if (n.outcome === 'done') return 'done';
  if (n.archived && !live) return 'removed';
  return 'idle';
}

const OUTCOME_STYLE: Record<Outcome, { label: string; color: string }> = {
  working: { label: 'Working', color: 'var(--apex-status-working)' },
  done:    { label: 'Done',    color: 'var(--apex-status-success)' },
  failed:  { label: 'Failed',  color: 'var(--apex-status-blocked)' },
  idle:    { label: 'Idle',    color: 'var(--apex-status-idle)' },
  removed: { label: 'Removed', color: 'var(--apex-ink-300)' },
};

function mascotStateFor(o: Outcome): MascotState {
  return o === 'working' ? 'working' : o === 'done' ? 'done' : o === 'failed' ? 'error' : 'idle';
}

function fmtDuration(ms: number): string {
  if (!(ms > 0)) return '—';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60), r = s % 60;
  if (m < 60) return `${m}m ${String(r).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

export function fmtTime(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const today = new Date();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === today.toDateString() ? time : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
}

/** First meaningful line of a task, stripped of harness boilerplate. */
export function taskSummary(n: HistoryNode): string {
  const firstTask = n.tasks.find((t) => t.act === 'request') ?? n.tasks[0];
  const raw = (firstTask?.subject && firstTask.subject.length > 3 ? firstTask.subject : '') ||
    n.objective || firstTask?.body || n.role || '';
  // Prompt-style tasks carry an "OBJECTIVE: …" step; that line says what the
  // agent was asked to do far better than the contract preamble before it.
  const objective = /OBJECTIVE\s*[:=]\s*([^\n]+?)(?:\.\s|;|\n|$)/i.exec(n.objective || firstTask?.body || '')?.[1];
  if (objective) {
    const o = objective.trim();
    const cap = o.charAt(0).toUpperCase() + o.slice(1);
    return cap.length > 110 ? `${cap.slice(0, 109)}…` : cap;
  }
  const line = raw
    .replace(/\[AUTONOMOUS WORKER TASK[^\]]*\]/gi, '')
    .split('\n').map((l) => l.trim()).find((l) => l.length > 0) ?? '';
  return line.length > 110 ? `${line.slice(0, 109)}…` : line;
}

/** Stable robot for an agent no longer in the store. */
function fallbackCharacter(id: string): AgentCharacterName {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pool = AGENT_CAST.filter((c) => c.name !== 'legend');
  return pool[h % pool.length].name;
}

function shortModel(model?: string): string {
  if (!model) return '';
  return model.replace(/^claude-/, '').replace(/\[.*?\]/g, '').split('/').pop() ?? model;
}

// ─── atoms ───────────────────────────────────────────────────────────────────

function Badge({ outcome }: { outcome: Outcome }) {
  const s = OUTCOME_STYLE[outcome];
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, padding: '1px 8px',
      borderRadius: 'var(--apex-radius-full)', fontFamily: UI, fontSize: 10.5, fontWeight: 650,
      color: s.color, background: `color-mix(in srgb, ${s.color} 13%, transparent)`, whiteSpace: 'nowrap',
    }}>
      <span style={{
        width: 6, height: 6, borderRadius: '50%', background: s.color,
        animation: outcome === 'working' ? 'apex-pulse 1.6s ease-in-out infinite' : undefined,
      }} />
      {outcome === 'done' ? '✓ Done' : s.label}
    </span>
  );
}

function Stat({ n, label }: { n: ReactNode; label: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
      <span style={{ fontFamily: UI, fontSize: 16, fontWeight: 700, color: 'var(--apex-ink-900)', fontVariantNumeric: 'tabular-nums' }}>{n}</span>
      <span style={{ fontFamily: UI, fontSize: 12, color: 'var(--apex-ink-500)' }}>{label}</span>
    </div>
  );
}

// ─── tree rows ───────────────────────────────────────────────────────────────

interface Row { node: HistoryNode; depth: number; last: boolean; ancestorsLast: boolean[] }

function flatten(nodes: HistoryNode[]): Row[] {
  const byParent = new Map<string, HistoryNode[]>();
  for (const n of nodes) {
    const list = byParent.get(n.parentId) ?? [];
    list.push(n);
    byParent.set(n.parentId, list);
  }
  const ids = new Set(nodes.map((n) => n.id));
  const rows: Row[] = [];
  const seen = new Set<string>();
  const walk = (parent: string, depth: number, ancestorsLast: boolean[]) => {
    const kids = byParent.get(parent) ?? [];
    kids.forEach((n, i) => {
      if (seen.has(n.id)) return;
      seen.add(n.id);
      const last = i === kids.length - 1;
      rows.push({ node: n, depth, last, ancestorsLast });
      walk(n.id, depth + 1, [...ancestorsLast, last]);
    });
  };
  walk('you', 0, []);
  // Orphans (parent unknown) hang off the root so nothing is ever hidden.
  for (const n of nodes) {
    if (!seen.has(n.id) && !ids.has(n.parentId)) {
      seen.add(n.id);
      rows.push({ node: n, depth: 0, last: true, ancestorsLast: [] });
      walk(n.id, 1, [true]);
    }
  }
  return rows;
}

function TreeRow({ row, live, selected, onSelect }: {
  row: Row; live: Agent | undefined; selected: boolean; onSelect: () => void;
}) {
  const n = row.node;
  const outcome = outcomeOf(n, live);
  const dur = n.createdAt ? (n.finishedAt ?? (outcome === 'working' ? Date.now() : 0)) - n.createdAt : 0;
  const character: AgentCharacterName = n.isGod ? 'legend' : (live?.character ?? fallbackCharacter(n.id));
  const INDENT = 26;
  return (
    <div
      onClick={onSelect}
      style={{
        position: 'relative', display: 'flex', alignItems: 'center', gap: 10,
        padding: `8px 12px 8px ${12 + row.depth * INDENT}px`,
        cursor: 'pointer',
        background: selected ? 'var(--apex-lemon-light)' : 'transparent',
        borderLeft: `3px solid ${selected ? 'var(--apex-lemon)' : 'transparent'}`,
        opacity: outcome === 'removed' ? 0.72 : 1,
      }}
    >
      {/* connector lines */}
      {row.ancestorsLast.map((aLast, i) => !aLast && i > 0 ? (
        <span key={i} style={{ position: 'absolute', left: 12 + i * INDENT - 14, top: 0, bottom: 0, width: 1, background: 'var(--apex-cream-300)' }} />
      ) : null)}
      {row.depth > 0 && (
        <>
          <span style={{ position: 'absolute', left: 12 + row.depth * INDENT - 14, top: 0, height: row.last ? '50%' : '100%', width: 1, background: 'var(--apex-cream-300)' }} />
          <span style={{ position: 'absolute', left: 12 + row.depth * INDENT - 14, top: '50%', width: 10, height: 1, background: 'var(--apex-cream-300)' }} />
        </>
      )}
      <div style={{
        width: 40, height: 40, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        filter: outcome === 'removed' ? 'grayscale(0.7)' : undefined,
      }}>
        <SpritePortrait character={character} scale={1.5} state={mascotStateFor(outcome)} roleHint={`${n.name}\n${live?.description ?? taskSummary(n)}`} />
      </div>
      <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span style={{ fontFamily: UI, fontSize: 13.5, fontWeight: 700, color: 'var(--apex-ink-900)', whiteSpace: 'nowrap' }}>{n.name}</span>
          {n.isGod && <span style={{ fontFamily: UI, fontSize: 9.5, fontWeight: 700, letterSpacing: '.06em', color: 'var(--apex-cream-50)', background: 'var(--apex-ink-900)', borderRadius: 4, padding: '1px 5px' }}>LEGEND</span>}
          <Badge outcome={outcome} />
          <span style={{ flex: 1 }} />
          {!n.isGod && <span style={{ fontFamily: MONO, fontSize: 11, color: 'var(--apex-ink-500)', whiteSpace: 'nowrap' }}>{fmtDuration(dur)}</span>}
        </div>
        <div style={{ fontFamily: UI, fontSize: 11.5, color: 'var(--apex-ink-500)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {n.isGod ? 'Orchestrator — plans the work and spawns Anchors' : (taskSummary(n) || 'No task recorded')}
        </div>
        <div style={{ fontFamily: MONO, fontSize: 10.5, color: 'var(--apex-ink-400)', whiteSpace: 'nowrap' }}>
          {[shortModel(live?.model), n.provider, n.createdAt ? `started ${fmtTime(n.createdAt)}` : ''].filter(Boolean).join(' · ')}
        </div>
      </div>
    </div>
  );
}

// ─── detail pane ─────────────────────────────────────────────────────────────

function MessageCard({ m, tone, title, task }: { m: HistoryMessage; tone: string; title: string; task?: boolean }) {
  const f = task ? formatTask(m.body) : null;
  const [showStd, setShowStd] = useState(false);
  return (
    <div style={{
      border: '1px solid var(--apex-cream-300)', borderRadius: 'var(--apex-radius-lg)',
      background: 'var(--apex-cream-100)', overflow: 'hidden',
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px',
        borderBottom: '1px solid var(--apex-cream-300)', background: `color-mix(in srgb, ${tone} 9%, var(--apex-cream-100))`,
      }}>
        <span style={{ width: 7, height: 7, borderRadius: '50%', background: tone }} />
        <span style={{ fontFamily: UI, fontSize: 12, fontWeight: 700, color: 'var(--apex-ink-900)' }}>{title}</span>
        {m.subject && !f && <span style={{ fontFamily: UI, fontSize: 12, color: 'var(--apex-ink-600)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>— {m.subject}</span>}
        {f?.role && (
          <span style={{ fontFamily: UI, fontSize: 11, fontWeight: 600, padding: '1px 8px', borderRadius: 'var(--apex-radius-full)', background: 'var(--apex-cream-200)', color: 'var(--apex-ink-700)' }}>
            role: {f.role}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <span style={{ fontFamily: MONO, fontSize: 10.5, color: 'var(--apex-ink-400)', whiteSpace: 'nowrap' }}>{fmtTime(m.ts)}</span>
      </div>
      <div className="apex-task-body" style={{ padding: '6px 16px 10px', fontFamily: UI, fontSize: 13, lineHeight: 1.55, color: 'var(--apex-ink-800)', maxHeight: 520, overflow: 'auto' }}>
        <MarkdownPreview source={f ? f.markdown : (m.body || '_(empty)_')} variant="card" />
        {f && f.boilerplate.length > 0 && (
          <div style={{ marginTop: 8, borderTop: '1px solid var(--apex-cream-200)', paddingTop: 8 }}>
            <button onClick={() => setShowStd((v) => !v)} style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, padding: 0, border: 'none', background: 'none', cursor: 'pointer',
              fontFamily: UI, fontSize: 12, color: 'var(--apex-ink-500)',
            }}>
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"
                style={{ transform: showStd ? 'rotate(90deg)' : 'none', transition: 'transform 160ms cubic-bezier(.23,1,.32,1)' }}><path d="m9 6 6 6-6 6" /></svg>
              Standard Apex instructions ({f.boilerplate.map((b) => b.title.toLowerCase()).join(', ')})
            </button>
            {showStd && f.boilerplate.map((b) => (
              <div key={b.title} style={{ marginTop: 6, color: 'var(--apex-ink-600)', fontSize: 12.5 }}>
                <div style={{ fontWeight: 600, color: 'var(--apex-ink-700)' }}>{b.title}</div>
                <MarkdownPreview source={b.markdown} variant="card" />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Detail({ node, live, nameOf }: { node: HistoryNode; live: Agent | undefined; nameOf: (id: string) => string }) {
  const outcome = outcomeOf(node, live);
  const dur = node.createdAt && node.finishedAt ? node.finishedAt - node.createdAt : 0;
  const results = node.results;
  const tasks = node.tasks;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 64, height: 64, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <SpritePortrait character={node.isGod ? 'legend' : (live?.character ?? fallbackCharacter(node.id))} scale={2.4}
            state={mascotStateFor(outcome)} roleHint={`${node.name}\n${live?.description ?? taskSummary(node)}`} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontFamily: UI, fontSize: 18, fontWeight: 700, color: 'var(--apex-ink-900)' }}>{node.name}</span>
            <Badge outcome={outcome} />
          </div>
          <span style={{ fontFamily: MONO, fontSize: 11.5, color: 'var(--apex-ink-500)' }}>
            {[
              node.isGod ? 'Legend (orchestrator)' : `spawned by ${nameOf(node.parentId)}`,
              shortModel(live?.model),
              node.createdAt ? `started ${fmtTime(node.createdAt)}` : '',
              dur ? `took ${fmtDuration(dur)}` : '',
            ].filter(Boolean).join(' · ')}
          </span>
        </div>
      </div>

      {!node.isGod && (node.objective || tasks.length > 0) && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionTitle>Task given</SectionTitle>
          {node.objective && !tasks.some((t) => t.body.includes(node.objective!.slice(0, 60))) && (
            <MessageCard m={{ id: 'objective', from: node.parentId, to: node.id, act: 'request', subject: 'objective', body: node.objective, ts: node.createdAt ?? 0 }}
              tone="var(--apex-sky)" title={`From ${nameOf(node.parentId)}`} task />
          )}
          {tasks.map((t) => (
            <MessageCard key={t.id} m={t} tone="var(--apex-sky)" title={`From ${nameOf(t.from)}`} task />
          ))}
        </section>
      )}

      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <SectionTitle>{node.isGod ? 'Messages the Legend sent' : 'Results sent back'}</SectionTitle>
        {results.length === 0 ? (
          <div style={{ fontFamily: UI, fontSize: 12.5, color: 'var(--apex-ink-500)', padding: '10px 2px' }}>
            {outcome === 'working' ? 'Still working — results appear here when it reports back.' : 'Nothing sent yet.'}
          </div>
        ) : results.map((r) => (
          <MessageCard key={r.id} m={r}
            tone={r.act === 'done' ? 'var(--apex-mint)' : r.act === 'failed' ? 'var(--apex-coral)' : 'var(--apex-lilac)'}
            title={`${r.act === 'done' ? 'Done' : r.act} → ${nameOf(r.to)}`} />
        ))}
      </section>

      {node.isGod && tasks.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SectionTitle>Messages the Legend received</SectionTitle>
          {tasks.map((t) => (
            <MessageCard key={t.id} m={t}
              tone={t.act === 'done' ? 'var(--apex-mint)' : 'var(--apex-sky)'}
              title={`${t.act === 'done' ? 'Done' : t.act} from ${nameOf(t.from)}`} />
          ))}
        </section>
      )}
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <span style={{ fontFamily: UI, fontSize: 11, fontWeight: 700, letterSpacing: '.09em', textTransform: 'uppercase', color: 'var(--apex-ink-500)' }}>
      {children}
    </span>
  );
}

// ─── view ────────────────────────────────────────────────────────────────────

export function HistoryTree() {
  const agents = useStore((s) => s.agents);
  const [history, setHistory] = useState<AgentHistory | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const costs = useRunCosts();
  const costTone = costs ? budgetTone(costs.totalUsd, costs.budgetUsd) : null;

  useEffect(() => {
    let alive = true;
    const load = () => window.apex.hiveHistory()
      .then((h) => { if (alive) { setHistory(h); setError(''); } })
      .catch((e) => { if (alive) setError(String(e)); });
    void load();
    const t = window.setInterval(load, POLL_MS);
    return () => { alive = false; window.clearInterval(t); };
  }, []);

  const liveById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);
  const nodes = history?.nodes ?? [];
  const rows = useMemo(() => flatten(nodes), [nodes]);
  const nameOf = (id: string) => (id === 'you' ? 'you' : nodes.find((n) => n.id === id)?.name ?? id);

  const workers = nodes.filter((n) => !n.isGod);
  const done = workers.filter((n) => n.outcome === 'done').length;
  const failed = workers.filter((n) => n.outcome === 'failed').length + (history?.failedSpawns.length ?? 0);
  const working = workers.filter((n) => ACTIVE.has(liveById.get(n.id)?.status ?? '')).length;
  const totalMs = workers.reduce((s, n) => s + (n.createdAt && n.finishedAt ? n.finishedAt - n.createdAt : 0), 0);

  const selected = nodes.find((n) => n.id === selId) ?? nodes.find((n) => !n.isGod) ?? nodes[0];

  return (
    <div style={{
      background: 'var(--apex-cream-100)', border: '1px solid var(--apex-cream-300)',
      borderRadius: 'var(--apex-radius-xl)', overflow: 'hidden',
      display: 'flex', flexDirection: 'column', minHeight: 520, flex: 1,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, padding: '12px 18px', borderBottom: '1px solid var(--apex-cream-300)', flexWrap: 'wrap' }}>
        <span style={{ fontFamily: UI, fontSize: 14, fontWeight: 700, color: 'var(--apex-ink-900)' }}>Agent history</span>
        <Stat n={workers.length} label={workers.length === 1 ? 'anchor created' : 'anchors created'} />
        <Stat n={done} label="done" />
        <Stat n={working} label="working" />
        <Stat n={failed} label="failed" />
        <Stat n={fmtDuration(totalMs)} label="total agent time" />
        {costs && (
          <Stat
            n={<span style={{ color: costTone && costTone.color !== 'var(--apex-mint)' ? costTone.color : undefined }}>{money(costs.totalUsd)}</span>}
            label={costs.budgetUsd ? `spent of ${money(costs.budgetUsd)} (est.)` : 'spent (est.)'}
          />
        )}
        {error && <span style={{ fontFamily: UI, fontSize: 12, color: 'var(--apex-coral)' }}>{error}</span>}
      </div>

      {nodes.length === 0 ? (
        <div style={{ padding: 40, textAlign: 'center', fontFamily: UI, fontSize: 13, color: 'var(--apex-ink-500)' }}>
          No agents yet. Give the Legend a task and every agent it creates will appear here.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 42%) 1fr', flex: 1, minHeight: 0 }}>
          <div style={{ borderRight: '1px solid var(--apex-cream-300)', overflow: 'auto', padding: '8px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 15px' }}>
              <span style={{ fontFamily: UI, fontSize: 11, fontWeight: 700, color: 'var(--apex-cream-50)', background: 'var(--apex-ink-900)', borderRadius: 999, padding: '3px 12px' }}>You</span>
            </div>
            {rows.map((r) => (
              <TreeRow key={r.node.id} row={{ ...r, depth: r.depth + 1, ancestorsLast: [true, ...r.ancestorsLast] }}
                live={liveById.get(r.node.id)} selected={selected?.id === r.node.id}
                onSelect={() => setSelId(r.node.id)} />
            ))}
            {(history?.failedSpawns.length ?? 0) > 0 && (
              <div style={{ padding: '10px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <SectionTitle>Failed to start</SectionTitle>
                {history!.failedSpawns.map((f, i) => (
                  <div key={i} style={{ fontFamily: UI, fontSize: 12, color: 'var(--apex-ink-700)' }}>
                    <b>{f.name}</b> <span style={{ color: 'var(--apex-ink-400)' }}>{fmtTime(f.ts)}</span>
                    {f.reason && <div style={{ color: 'var(--apex-coral)', fontSize: 11.5 }}>{f.reason}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div style={{ overflow: 'auto', padding: 18 }}>
            {selected && <Detail node={selected} live={liveById.get(selected.id)} nameOf={nameOf} />}
          </div>
        </div>
      )}
    </div>
  );
}
