/**
 * Plan view: the Legend's plan as a checklist that ticks off as Anchors
 * report back.
 *
 * Three sources, newest data wins:
 *   - Goal: what you asked the Legend (from its transcript).
 *   - The Legend's own checklist, when it keeps one with TodoWrite (it is
 *     told to in its first prompt).
 *   - One step per Anchor it handed work to (from the hive history), ticked
 *     when that Anchor reports "done", red when it failed.
 */
import { useEffect, useState } from 'react';
import { useStore } from '@/store/store';
import { SpritePortrait } from '@/components/SpritePortrait';
import { taskSummary, fmtTime } from '@/scene/HistoryTree';
import type { AgentHistory, HistoryNode } from '../../../main/agentHistory';

type LegendPlan = Awaited<ReturnType<Window['apex']['hivePlan']>>;
type StepState = 'done' | 'active' | 'failed' | 'todo';

const UI = 'var(--apex-font-ui)';
const ACTIVE = new Set(['working', 'thinking', 'typing', 'compacting', 'looping']);

function Tick({ state }: { state: StepState }) {
  const base = {
    width: 20, height: 20, borderRadius: 6, flexShrink: 0, display: 'inline-flex',
    alignItems: 'center', justifyContent: 'center', marginTop: 1,
  } as const;
  if (state === 'done') {
    return (
      <span style={{ ...base, background: 'var(--apex-status-success)' }}>
        <svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.6l4.5-5" fill="none" stroke="var(--apex-on-accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
    );
  }
  if (state === 'failed') {
    return (
      <span style={{ ...base, background: 'var(--apex-status-blocked)' }}>
        <svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 2l6 6M8 2 2 8" stroke="var(--apex-on-accent)" strokeWidth="1.8" strokeLinecap="round" /></svg>
      </span>
    );
  }
  if (state === 'active') {
    return (
      <span style={{ ...base, border: '2px solid var(--apex-status-working)' }}>
        <span style={{ animation: 'apex-pulse 1.6s ease-in-out infinite', width: 8, height: 8, borderRadius: 4, background: 'var(--apex-status-working)' }} />
      </span>
    );
  }
  return <span style={{ ...base, border: '2px solid var(--apex-cream-300)' }} />;
}

function Step({ state, title, detail, meta, who }: {
  state: StepState; title: string; detail?: string; meta?: string; who?: { character: string; name: string };
}) {
  return (
    <div style={{ display: 'flex', gap: 12, padding: '10px 0' }}>
      <Tick state={state} />
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span style={{
            fontFamily: UI, fontSize: 14, fontWeight: 550, lineHeight: '20px',
            color: state === 'done' ? 'var(--apex-ink-500)' : 'var(--apex-ink-900)',
            textDecoration: state === 'done' ? 'line-through' : 'none', textDecorationColor: 'var(--apex-ink-300)',
          }}>{title}</span>
        </div>
        {(who || meta) && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: UI, fontSize: 12, color: 'var(--apex-ink-500)' }}>
            {who && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 18, height: 18, borderRadius: 5, background: 'var(--apex-cream-200)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                  <SpritePortrait character={who.character as never} scale={0.6} roleHint={who.name} />
                </span>
                {who.name}
              </span>
            )}
            {meta && <span>{meta}</span>}
          </div>
        )}
        {detail && (
          <div style={{
            fontFamily: UI, fontSize: 12.5, lineHeight: '18px', color: 'var(--apex-ink-600)',
            background: 'var(--apex-cream-100)', border: '1px solid var(--apex-cream-200)', borderRadius: 8, padding: '6px 10px',
            overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical',
          }}>{detail}</div>
        )}
      </div>
    </div>
  );
}

function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section style={{
      background: 'var(--apex-cream-50)', border: '1px solid var(--apex-cream-300)', borderRadius: 'var(--apex-radius-lg)',
      padding: '14px 18px',
    }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 4 }}>
        <span style={{ fontFamily: UI, fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--apex-ink-500)' }}>{title}</span>
        <span style={{ flex: 1 }} />
        {right}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>{children}</div>
    </section>
  );
}

/** First line of an Anchor's last result, for the "reported back" note. */
function resultLine(n: HistoryNode): string | undefined {
  const r = [...n.results].reverse().find((m) => m.act === 'done' || m.act === 'failed') ?? n.results[n.results.length - 1];
  const line = (r?.subject && r.subject.length > 3 ? r.subject : r?.body ?? '').split('\n').map((l) => l.trim()).find(Boolean);
  return line ? (line.length > 220 ? `${line.slice(0, 219)}…` : line) : undefined;
}

export function PlanView() {
  const agents = useStore((s) => s.agents);
  const [plan, setPlan] = useState<LegendPlan | null>(null);
  const [history, setHistory] = useState<AgentHistory | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => {
      void window.apex.hivePlan().then((p) => { if (alive) setPlan(p); }).catch(() => { /* keep last */ });
      void window.apex.hiveHistory().then((h) => { if (alive) setHistory(h); }).catch(() => { /* keep last */ });
    };
    load();
    const t = window.setInterval(load, 4000);
    return () => { alive = false; window.clearInterval(t); };
  }, []);

  const god = agents.find((a) => a.isGod);
  const godName = god?.name ?? 'Legend';
  // Only Anchors the Legend handed work to belong in its plan.
  const anchors = (history?.nodes ?? []).filter((n) => !n.isGod && (n.objective || n.tasks.length)).sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));

  const anchorSteps = anchors.map((n) => {
    const live = agents.find((a) => a.id === n.id);
    const state: StepState = live && ACTIVE.has(live.status) ? 'active'
      : n.outcome === 'done' ? 'done' : n.outcome === 'failed' ? 'failed'
      : n.tasks.length ? 'active' : 'todo';
    return {
      key: n.id, state, title: taskSummary(n) || `Work for ${n.name}`,
      who: { character: live?.character ?? 'builder', name: n.name },
      meta: state === 'done' ? `reported back ${fmtTime(n.finishedAt)}` : state === 'failed' ? `failed ${fmtTime(n.finishedAt)}`
        : state === 'active' ? 'working on it' : 'not started',
      detail: state === 'done' || state === 'failed' ? resultLine(n) : undefined,
    };
  });
  for (const f of history?.failedSpawns ?? []) {
    anchorSteps.push({ key: `failed-${f.ts}`, state: 'failed', title: f.objective.split('\n')[0].slice(0, 110), who: { character: 'builder', name: f.name }, meta: `couldn’t start${f.reason ? ` · ${f.reason}` : ''}`, detail: undefined });
  }

  const todos = plan?.todos ?? [];
  const legendBusy = !!god && ACTIVE.has(god.status);
  const allAnchorsDone = anchorSteps.length > 0 && anchorSteps.every((s) => s.state === 'done' || s.state === 'failed');
  const reportState: StepState = allAnchorsDone && !legendBusy ? 'done' : allAnchorsDone ? 'active' : 'todo';

  // Progress counts the Legend's own checklist when it has one, else the Anchor steps.
  const counted = todos.length
    ? todos.map((t) => (t.status === 'completed' ? 'done' : 'x'))
    : [...anchorSteps.map((s) => s.state), ...(anchorSteps.length ? [reportState] : [])];
  const done = counted.filter((s) => s === 'done').length;
  const total = counted.length;
  const goal = plan?.requests[plan.requests.length - 1];
  const earlier = (plan?.requests ?? []).slice(0, -1);

  const empty = !goal && !todos.length && !anchorSteps.length;

  return (
    <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: 'var(--apex-cream-100)' }}>
      <div style={{ maxWidth: 760, margin: '0 auto', padding: '20px 20px 40px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {empty ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', fontFamily: UI, color: 'var(--apex-ink-500)' }}>
            <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--apex-ink-800)', marginBottom: 6 }}>No plan yet</div>
            <div style={{ fontSize: 13 }}>Ask {godName} for something. Its plan shows up here and ticks off as the Anchors report back.</div>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ fontFamily: UI, fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--apex-ink-500)' }}>Goal</span>
              <div style={{
                fontFamily: UI, fontSize: 17, fontWeight: 600, lineHeight: '24px', color: 'var(--apex-ink-900)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
                ...(goalOpen ? {} : { overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' as const }),
              }}>
                {goal ? (goalOpen ? goal.text : goal.text.split(/\n\s*\n/)[0]) : `Your request to ${godName}`}
              </div>
              {!!goal && (goal.text.length > 160 || /\n\s*\n/.test(goal.text)) && (
                <button onClick={() => setGoalOpen((v) => !v)} style={{ alignSelf: 'flex-start', border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: UI, fontSize: 12.5, fontWeight: 600, color: 'var(--apex-ink-600)' }}>
                  {goalOpen ? 'Show less' : 'Show full request'}
                </button>
              )}
              {goal?.ts ? <span style={{ fontFamily: UI, fontSize: 12, color: 'var(--apex-ink-500)' }}>Asked {fmtTime(goal.ts)}</span> : null}
              {total > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
                  <div style={{ flex: 1, height: 8, borderRadius: 4, background: 'var(--apex-cream-200)', overflow: 'hidden' }}>
                    <div style={{
                      height: '100%', width: `${(done / total) * 100}%`, background: 'var(--apex-status-success)',
                      transition: 'width 500ms cubic-bezier(.23,1,.32,1)',
                    }} />
                  </div>
                  <span style={{ fontFamily: UI, fontSize: 12.5, fontWeight: 600, color: 'var(--apex-ink-700)', whiteSpace: 'nowrap' }}>{done} of {total} done</span>
                </div>
              )}
            </div>

            {todos.length > 0 && (
              <Section title={`${godName}’s checklist`} right={plan?.todosAt ? <span style={{ fontFamily: UI, fontSize: 11.5, color: 'var(--apex-ink-400)' }}>updated {fmtTime(plan.todosAt)}</span> : undefined}>
                {todos.map((t, i) => (
                  <Step key={i} title={t.text}
                    state={t.status === 'completed' ? 'done' : t.status === 'in_progress' ? 'active' : 'todo'} />
                ))}
              </Section>
            )}

            {anchorSteps.length > 0 && (
              <Section title={todos.length ? 'Handed to Anchors' : 'Plan'}>
                {anchorSteps.map((s) => <Step key={s.key} state={s.state} title={s.title} who={s.who} meta={s.meta} detail={s.detail} />)}
                <Step state={reportState} title={`${godName} checks the work and reports back to you`}
                  who={{ character: 'legend', name: godName }}
                  meta={reportState === 'done' ? 'done' : reportState === 'active' ? 'working on it' : 'after the Anchors finish'} />
              </Section>
            )}

            {earlier.length > 0 && (
              <details style={{ fontFamily: UI, fontSize: 12.5, color: 'var(--apex-ink-600)' }}>
                <summary style={{ cursor: 'pointer', color: 'var(--apex-ink-500)' }}>Earlier requests ({earlier.length})</summary>
                <ul style={{ margin: '8px 0 0', paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {earlier.slice().reverse().map((r, i) => <li key={i}>{r.text.split('\n')[0]} <span style={{ color: 'var(--apex-ink-400)' }}>· {fmtTime(r.ts)}</span></li>)}
                </ul>
              </details>
            )}
          </>
        )}
      </div>
    </div>
  );
}
