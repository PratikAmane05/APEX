/**
 * Cost and token meter: what this agent and the whole run have spent, against
 * the budget set in Settings → Budget & safety.
 *
 * Figures are ESTIMATES from each agent's token counts (main/runCosts.ts) and
 * are labelled that way. The budget only warns: amber from 80%, red past it.
 */
import { useEffect, useState } from 'react';

type RunCosts = Awaited<ReturnType<Window['apex']['hiveCosts']>>;
type AgentCost = RunCosts['agents'][number];

const UI = 'var(--apex-font-ui)';
const MONO = 'var(--apex-font-mono)';

export function money(n: number): string {
  if (n === 0) return '$0.00';
  if (n < 0.01) return '<$0.01';
  return n < 100 ? `$${n.toFixed(2)}` : `$${Math.round(n)}`;
}
export function tokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`;
  return String(n);
}
const allTokens = (a: AgentCost) => a.input + a.output + a.cacheRead + a.cacheWrite;

/** Polls the run's costs (every 10s). Shared by the meter and small badges. */
export function useRunCosts(): RunCosts | null {
  const [costs, setCosts] = useState<RunCosts | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => window.apex.hiveCosts().then((c) => { if (alive) setCosts(c); }).catch(() => { /* keep last */ });
    void load();
    const t = window.setInterval(load, 10_000);
    return () => { alive = false; window.clearInterval(t); };
  }, []);
  return costs;
}

export function budgetTone(spent: number, budget?: number): { color: string; label: string } | null {
  if (!budget) return null;
  const pct = spent / budget;
  if (pct >= 1) return { color: 'var(--apex-coral)', label: `Over budget by ${money(spent - budget)}` };
  if (pct >= 0.8) return { color: 'var(--apex-peach)', label: `${Math.round(pct * 100)}% of budget used` };
  return { color: 'var(--apex-mint)', label: `${Math.round(pct * 100)}% of budget used` };
}

function Split({ a }: { a: AgentCost }) {
  const total = allTokens(a) || 1;
  const parts = [
    { k: 'Fresh input', v: a.input + a.cacheWrite, c: 'var(--apex-status-working)' },
    { k: 'Output', v: a.output, c: 'var(--apex-peach)' },
    { k: 'Cached', v: a.cacheRead, c: 'var(--apex-ink-300)' },
  ];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', background: 'var(--apex-cream-200)' }}>
        {parts.map((p) => <div key={p.k} style={{ width: `${(p.v / total) * 100}%`, background: p.c }} />)}
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {parts.map((p) => (
          <span key={p.k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: UI, fontSize: 11.5, color: 'var(--apex-ink-600)' }}>
            <span style={{ width: 7, height: 7, borderRadius: 2, background: p.c }} />
            {p.k} <span style={{ fontFamily: MONO, color: 'var(--apex-ink-800)' }}>{tokens(p.v)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function CostMeter({ agentId }: { agentId?: string }) {
  const costs = useRunCosts();
  if (!costs) return <div style={{ padding: 14, fontFamily: UI, fontSize: 12.5, color: 'var(--apex-ink-500)' }}>Adding up costs…</div>;

  const me = agentId ? costs.agents.find((a) => a.id === agentId) : undefined;
  const tone = budgetTone(costs.totalUsd, costs.budgetUsd);
  const max = Math.max(0.0001, ...costs.agents.map((a) => a.usd));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 12 }}>
      {me && (
        <div style={card}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={label}>This agent</span>
            <span style={{ flex: 1 }} />
            {me.model && <span style={{ fontFamily: MONO, fontSize: 11, color: 'var(--apex-ink-500)' }}>{me.model.replace(/^claude-/, '')}</span>}
          </div>
          {me.known ? (
            <>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontFamily: UI, fontSize: 24, fontWeight: 700, color: 'var(--apex-ink-900)', letterSpacing: '-.02em' }}>{money(me.usd)}</span>
                <span style={{ fontFamily: UI, fontSize: 12, color: 'var(--apex-ink-500)' }}>{tokens(allTokens(me))} tokens</span>
              </div>
              <Split a={me} />
            </>
          ) : (
            <span style={{ fontFamily: UI, fontSize: 12.5, color: 'var(--apex-ink-500)' }}>Cost isn’t tracked for this engine.</span>
          )}
        </div>
      )}

      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={label}>Whole run</span>
          <span style={{ flex: 1 }} />
          {tone && <span style={{ fontFamily: UI, fontSize: 11.5, fontWeight: 600, color: tone.color }}>{tone.label}</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <span style={{ fontFamily: UI, fontSize: 24, fontWeight: 700, color: tone && tone.color !== 'var(--apex-mint)' ? tone.color : 'var(--apex-ink-900)', letterSpacing: '-.02em' }}>
            {money(costs.totalUsd)}
          </span>
          <span style={{ fontFamily: UI, fontSize: 12, color: 'var(--apex-ink-500)' }}>
            {costs.budgetUsd ? `of ${money(costs.budgetUsd)} budget` : 'no budget set'} · {tokens(costs.totalTokens)} tokens
          </span>
        </div>
        {costs.budgetUsd ? (
          <div style={{ height: 6, borderRadius: 3, background: 'var(--apex-cream-200)', overflow: 'hidden' }}>
            <div style={{
              height: '100%', width: `${Math.min(100, (costs.totalUsd / costs.budgetUsd) * 100)}%`,
              background: tone?.color ?? 'var(--apex-mint)', transition: 'width 400ms cubic-bezier(.23,1,.32,1)',
            }} />
          </div>
        ) : (
          <span style={{ fontFamily: UI, fontSize: 11.5, color: 'var(--apex-ink-500)' }}>Set a budget in Settings → Budget &amp; safety to get a warning.</span>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
          {costs.agents.filter((a) => a.known || !a.archived).map((a) => (
            <div key={a.id} style={{ display: 'grid', gridTemplateColumns: '90px 1fr 60px', alignItems: 'center', gap: 8, opacity: a.archived ? 0.6 : 1 }}>
              <span style={{
                fontFamily: UI, fontSize: 12, fontWeight: a.id === agentId ? 650 : 500, color: 'var(--apex-ink-800)',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }} title={a.name}>{a.name}</span>
              <div style={{ height: 6, borderRadius: 3, background: 'var(--apex-cream-200)', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${(a.usd / max) * 100}%`, background: a.id === agentId ? 'var(--apex-lemon)' : 'var(--apex-ink-300)' }} />
              </div>
              <span style={{ fontFamily: MONO, fontSize: 11.5, color: 'var(--apex-ink-700)', textAlign: 'right' }}>{a.known ? money(a.usd) : '—'}</span>
            </div>
          ))}
        </div>
        <span style={{ fontFamily: UI, fontSize: 11, color: 'var(--apex-ink-400)' }}>Estimated from token counts at list prices.</span>
      </div>
    </div>
  );
}

const card = {
  display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px',
  background: 'var(--apex-cream-100)', border: '1px solid var(--apex-cream-300)', borderRadius: 'var(--apex-radius-lg)',
} as const;
const label = { fontFamily: UI, fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--apex-ink-500)' } as const;
