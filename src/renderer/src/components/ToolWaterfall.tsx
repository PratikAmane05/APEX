import { useTranslation } from 'react-i18next';
import { useAgentSpans } from '@/hooks/useTelemetry';
import { CostMeter } from './CostMeter';

/**
 * Per-agent tool-call timeline (#7B.2) — a horizontal waterfall of tool spans
 * from live `tool_result` telemetry. Each bar is one tool call, width ∝ its
 * duration, mint=success / coral=failure. A header band shows cumulative cost
 * with the cache-vs-fresh split made visible (fixes cost bug #1.1.3). This is
 * the headline upgrade over the old bare tool-count proxy.
 */
export function ToolWaterfall({ agentId }: { agentId: string }) {
  const { t } = useTranslation();
  const spans = useAgentSpans(agentId);

  const maxDur = Math.max(1, ...spans.map((s) => s.durationMs));
  const recent = spans.slice(-60); // keep the view legible

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'var(--apex-cream-50)', overflowY: 'auto' }}>
      {/* Cost and token meter: this agent, the whole run, the budget. */}
      <CostMeter agentId={agentId} />

      {/* Waterfall */}
      <div style={{ padding: '2px 14px 6px', fontFamily: 'var(--apex-font-ui)', fontSize: 11, fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--apex-ink-500)' }}>
        Tool calls
      </div>
      <div style={{ flex: 1, minHeight: 120, overflowY: 'auto', padding: '4px 14px 12px' }}>
        {recent.length === 0 && (
          <div style={{ fontSize: 12, color: 'var(--apex-ink-500)' }}>
            {t('toolWaterfall.empty')}
          </div>
        )}
        {recent.map((s, i) => {
          const pct = Math.max(2, Math.round((s.durationMs / maxDur) * 100));
          const ok = s.success && s.tool !== 'api_error';
          return (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
              <span style={{ width: 88, fontSize: 11, color: 'var(--apex-ink-700)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={s.error ?? s.tool}>
                {s.tool}
              </span>
              <div style={{ flex: 1, height: 8, borderRadius: 4, overflow: 'hidden', background: 'var(--apex-cream-200)' }}>
                <div
                  title={s.error
                    ? `${s.tool}: ${s.error}`
                    : ok
                      ? t('toolWaterfall.barOk', { tool: s.tool, ms: s.durationMs })
                      : t('toolWaterfall.barFailed', { tool: s.tool, ms: s.durationMs })}
                  style={{ width: `${pct}%`, height: '100%', background: ok ? 'var(--apex-mint)' : 'var(--apex-coral)' }}
                />
              </div>
              <span style={{ width: 54, textAlign: 'right', fontFamily: 'var(--apex-font-mono)', fontSize: 11, color: 'var(--apex-ink-500)' }}>
                {fmtDur(s.durationMs)}
              </span>
              <span style={{ width: 12, textAlign: 'center', fontSize: 11, color: ok ? 'var(--apex-mint)' : 'var(--apex-coral)' }}>
                {ok ? '✓' : '✗'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function fmtDur(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.round(ms)}ms`;
}
