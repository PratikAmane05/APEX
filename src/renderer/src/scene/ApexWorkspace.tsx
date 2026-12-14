/**
 * ApexWorkspace — the main agent-floor view.
 *
 * A clean React dashboard in place of the pixel-art map: a fleet summary bar,
 * a featured orchestrator card, and a responsive grid of worker cards. Each
 * card carries the agent's pixel portrait, live status, current activity and
 * progress so the whole fleet reads at a glance.
 */
import { CSSProperties, ReactNode, useState, useEffect } from 'react';
import { useStore } from '@/store/store';
import type { Agent } from '@/store/store';
import type { StatusKind } from '@/components/PixelBadge';
import { SpritePortrait } from '@/components/SpritePortrait';
import { CAST_BY_NAME } from '@/scene/office/cast';
import { mascotRole } from '@/components/mascot';
import { FlowGraph } from '@/scene/FlowGraph';
import { HistoryTree } from '@/scene/HistoryTree';
import { PlanView } from '@/scene/PlanView';
import { PreviewPanel } from '@/scene/PreviewPanel';

export type WorkspaceView = 'flow' | 'cards' | 'plan' | 'history' | 'preview';
import {
  type AgentProvider,
  type HarnessConfig,
  modelProvidersForAgent,
  modelsForProvider,
  buildSpawnCommand,
  tokenizeCommand,
} from '@/store/config';

// ─── Status presentation ─────────────────────────────────────────────────────

const STATUS_COLOR: Record<StatusKind, string> = {
  idle:       'var(--apex-status-idle)',
  thinking:   'var(--apex-status-thinking)',
  working:    'var(--apex-status-working)',
  waiting:    'var(--apex-status-waiting)',
  blocked:    'var(--apex-status-blocked)',
  success:    'var(--apex-status-success)',
  ghost:      'var(--apex-status-ghost)',
  compacting: 'var(--apex-status-compacting)',
  looping:    'var(--apex-status-looping)',
  typing:     'var(--apex-status-typing)',
};

const STATUS_LABEL: Record<StatusKind, string> = {
  idle: 'Idle', thinking: 'Thinking', working: 'Working', waiting: 'Waiting',
  blocked: 'Needs you', success: 'Done', ghost: 'Offline',
  compacting: 'Compacting', looping: 'Looping', typing: 'Typing',
};

const ACTIVE = new Set<StatusKind>(['working', 'thinking', 'typing', 'compacting', 'looping']);


// ─── Helpers ─────────────────────────────────────────────────────────────────

function cleanActivity(text: string): string {
  return text.replace(/<[^>]+>/g, '').replace(/^[<>\s]+/, '').trim();
}

/** 'claude-sonnet-4-6[1m]' → 'Sonnet 4.6 · 1M', 'gemini-3-pro' → 'Gemini 3 Pro'. */
function shortModel(model?: string): string | null {
  if (!model) return null;
  const ctx = /\[(\d+m)\]/i.exec(model)?.[1]?.toUpperCase();
  const base = model.replace(/\[.*?\]/g, '').replace(/^claude-/, '').replace(/-\d{8}$/, '');
  const m = /^(opus|sonnet|haiku|fable)-(\d+)-(\d+)$/.exec(base);
  const pretty = m
    ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}`
    : base.split('-').map(w => w[0]?.toUpperCase() + w.slice(1)).join(' ');
  return ctx ? `${pretty} · ${ctx}` : pretty;
}

const ROLE_TEXT: Record<string, string> = {
  designer: 'Designer — UI and styling', builder: 'Builder — writes the code', tester: 'Tester — checks it works',
  researcher: 'Researcher — finds things out', writer: 'Writer — docs and copy', custom: 'Anchor',
};

/** One short line saying what this agent is for. Descriptions are often the
 *  whole task contract ("SHARED CONTRACT (Task Board: …"), which is useless
 *  truncated to one line, so a long one gives way to the agent's role. */
function roleOf(agent: Agent): string {
  if (agent.isGod) return 'Orchestrator — plans the work and hands it to Anchors';
  const d = agent.description?.trim().split('\n')[0] ?? '';
  if (d && d.length <= 60 && !/contract|\[|:\s*$/i.test(d)) return d;
  return ROLE_TEXT[mascotRole(agent.character, agent.name)] ?? CAST_BY_NAME[agent.character]?.blurb ?? '';
}

// ─── Atoms ───────────────────────────────────────────────────────────────────

function Pill({ bg, color, children, style }: { bg: string; color: string; children: ReactNode; style?: CSSProperties }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      fontFamily: 'var(--apex-font-ui)', fontSize: 10.5, fontWeight: 600,
      letterSpacing: '.01em', lineHeight: '16px',
      background: bg, color, borderRadius: 'var(--apex-radius-full)',
      padding: '2px 8px', whiteSpace: 'nowrap', ...style,
    }}>
      {children}
    </span>
  );
}

function StatusPill({ status }: { status: StatusKind }) {
  const color = STATUS_COLOR[status];
  const live = ACTIVE.has(status);
  return (
    <Pill bg={`color-mix(in srgb, ${color} 14%, transparent)`} color={color}>
      <span style={{
        width: 6, height: 6, borderRadius: '50%', background: color, display: 'inline-block',
        animation: live ? 'apex-pulse 1.6s ease-in-out infinite' : undefined,
      }} />
      {STATUS_LABEL[status]}
      {status === 'thinking' && <ThinkingDots color={color} />}
    </Pill>
  );
}

function ThinkingDots({ color }: { color: string }) {
  return (
    <span style={{ display: 'inline-flex', gap: 2, marginLeft: 1 }}>
      {[0, 1, 2].map(i => (
        <span key={i} style={{
          width: 3, height: 3, borderRadius: '50%', background: color,
          animation: `apex-dot 1.2s ease-in-out ${i * 0.15}s infinite`,
        }} />
      ))}
    </span>
  );
}

/** Pixel portrait on a soft accent tile, with the status dot pinned to a corner. */
function Portrait({ agent, size }: { agent: Agent; size: 'lg' | 'md' }) {
  const scale = size === 'lg' ? 3.3 : 2.2;
  const box = size === 'lg' ? 96 : 64;
  const color = STATUS_COLOR[agent.status];
  const live = ACTIVE.has(agent.status);
  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <div style={{
        width: box, height: box,
        borderRadius: size === 'lg' ? 'var(--apex-radius-xl)' : 'var(--apex-radius-lg)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        filter: agent.status === 'ghost' ? 'grayscale(1) opacity(0.55)' : undefined,
      }}>
        <SpritePortrait character={agent.isGod ? 'legend' : agent.character} scale={scale} status={agent.status}
          roleHint={`${agent.name}\n${agent.description ?? ''}`} />
      </div>
      <span style={{
        position: 'absolute', right: -3, bottom: -3,
        width: size === 'lg' ? 16 : 13, height: size === 'lg' ? 16 : 13,
        borderRadius: '50%', background: color,
        border: '2.5px solid var(--apex-cream-100)',
        boxShadow: live ? `0 0 0 3px color-mix(in srgb, ${color} 25%, transparent)` : 'none',
        transition: 'background 200ms ease, box-shadow 200ms ease',
      }} />
    </div>
  );
}

function ProgressBar({ agent, height }: { agent: Agent; height: number }) {
  if (agent.status !== 'working' || !(agent.progress > 0)) return null;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height, background: 'var(--apex-cream-200)' }}>
      <div style={{
        height: '100%', width: `${Math.min(100, agent.progress * 100)}%`,
        background: 'linear-gradient(90deg, var(--apex-lemon), var(--apex-lilac))',
        transition: 'width 500ms ease',
      }} />
    </div>
  );
}

function ContextRing({ used, limit }: { used: number; limit: number }) {
  const pct = Math.max(0, Math.min(100, Math.round((used / limit) * 100)));
  const color = pct > 85 ? 'var(--apex-coral)' : pct > 65 ? 'var(--apex-peach)' : 'var(--apex-lemon)';
  const r = 22, c = 2 * Math.PI * r;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, flexShrink: 0 }}>
      <svg width="56" height="56" viewBox="0 0 56 56" style={{ transform: 'rotate(-90deg)' }}>
        <circle cx="28" cy="28" r={r} fill="none" stroke="var(--apex-cream-200)" strokeWidth="5" />
        <circle cx="28" cy="28" r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)}
          style={{ transition: 'stroke-dashoffset 600ms ease, stroke 300ms ease' }} />
        <text x="28" y="28" textAnchor="middle" dominantBaseline="central"
          transform="rotate(90 28 28)"
          style={{ fontFamily: 'var(--apex-font-ui)', fontWeight: 700, fontSize: 12, fill: 'var(--apex-ink-900)' }}>
          {pct}%
        </text>
      </svg>
      <span style={{ fontFamily: 'var(--apex-font-ui)', fontSize: 9.5, fontWeight: 600, letterSpacing: '.08em', color: 'var(--apex-ink-500)' }}>
        CONTEXT
      </span>
    </div>
  );
}

function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
      <span style={{
        fontFamily: 'var(--apex-font-ui)', fontSize: 11, fontWeight: 700,
        letterSpacing: '.09em', textTransform: 'uppercase', color: 'var(--apex-ink-500)',
      }}>
        {children}
      </span>
      {right}
    </div>
  );
}

// ─── Fleet summary bar ───────────────────────────────────────────────────────

function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string; options: { id: T; text: string }[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
      <span style={{ fontFamily: 'var(--apex-font-ui)', fontSize: 11.5, color: 'var(--apex-ink-500)' }}>{label}</span>
      <div role="radiogroup" aria-label={label} style={{
        display: 'flex', padding: 2, gap: 2, borderRadius: 8, background: 'var(--apex-cream-200)',
      }}>
        {options.map(o => {
          const on = o.id === value;
          return (
            <button key={o.id} role="radio" aria-checked={on} onClick={() => onChange(o.id)} style={{
              padding: '4px 12px', border: 'none', borderRadius: 6, cursor: 'pointer',
              fontFamily: 'var(--apex-font-ui)', fontSize: 12, fontWeight: on ? 600 : 500,
              background: on ? 'var(--apex-cream-100)' : 'transparent',
              color: on ? 'var(--apex-ink-900)' : 'var(--apex-ink-500)',
              boxShadow: on ? '0 1px 2px rgba(0,0,0,.08), inset 0 0 0 1px var(--apex-cream-300)' : 'none',
              transition: 'background 120ms, color 120ms',
            }}>
              {o.text}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function FleetBar({ workers, view, onView }: { workers: Agent[]; view: WorkspaceView; onView: (v: WorkspaceView) => void }) {
  const total = workers.length;
  const active = workers.filter(a => ACTIVE.has(a.status)).length;
  const blocked = workers.filter(a => a.status === 'blocked').length;
  const waiting = workers.filter(a => a.status === 'waiting').length;
  const idle = Math.max(0, total - active - blocked - waiting);

  const Stat = ({ n, label, color }: { n: number; label: string; color?: string }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>
      {color && <span style={{ width: 7, height: 7, borderRadius: '50%', background: color }} />}
      <span style={{ fontFamily: 'var(--apex-font-ui)', fontSize: 15, fontWeight: 650, color: 'var(--apex-ink-900)', fontVariantNumeric: 'tabular-nums' }}>{n}</span>
      <span style={{ fontFamily: 'var(--apex-font-ui)', fontSize: 12, color: 'var(--apex-ink-500)' }}>{label}</span>
    </div>
  );

  return (
    <div style={{
      background: 'var(--apex-cream-100)',
      border: '1px solid var(--apex-cream-300)',
      borderRadius: 'var(--apex-radius-xl)',
      padding: '10px 16px',
      display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap', rowGap: 10,
    }}>
      <Stat n={total} label={total === 1 ? 'anchor' : 'anchors'} />
      <span style={{ width: 1, height: 18, background: 'var(--apex-cream-300)' }} />
      <Stat n={active} label="working" color="var(--apex-status-working)" />
      <Stat n={blocked} label="need you" color="var(--apex-status-blocked)" />
      <Stat n={waiting} label="waiting" color="var(--apex-status-waiting)" />
      <Stat n={idle} label="idle" color="var(--apex-status-idle)" />
      <div style={{ flex: 1 }} />
      <Segmented label="View" value={view} onChange={onView}
        options={[{ id: 'flow', text: 'Flow' }, { id: 'cards', text: 'Cards' }, { id: 'plan', text: 'Plan' }, { id: 'history', text: 'History' }, { id: 'preview', text: 'Preview' }]} />
    </div>
  );
}

// ─── Legend configure panel ──────────────────────────────────────────────────

function LegendConfigPanel({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const [selProvider, setSelProvider] = useState<AgentProvider>('claude');
  const [selModel, setSelModel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    window.apex.getConfig().then((cfg: HarnessConfig) => {
      setSelProvider(cfg.godProvider ?? 'claude');
      setSelModel(cfg.godModel ?? '');
    }).catch(() => {});
  }, []);

  const changeProvider = (p: AgentProvider) => { setSelProvider(p); setSelModel(''); };
  const engines = modelProvidersForAgent(true);
  const models = modelsForProvider(selProvider);

  const applyRestart = async () => {
    setBusy(true);
    setError('');
    try {
      const cfg: HarnessConfig = await window.apex.getConfig();
      const modelPatch = selModel || undefined;
      await window.apex.updateConfig({ godProvider: selProvider, godModel: modelPatch } as Partial<HarnessConfig>);
      const command = buildSpawnCommand(cfg, modelPatch, selProvider);
      const [exe, ...args] = tokenizeCommand(command.trim());
      if (agent.ptyId) {
        const killRes = await window.apex.killPty(agent.ptyId);
        if (!killRes.ok && !/^no pty:/.test(killRes.error ?? '')) {
          throw new Error(killRes.error ?? 'Could not stop Legend.');
        }
      }
      const spawnRes = await window.apex.spawnPty({
        id: agent.ptyId ?? 'pty-god',
        cwd: agent.cwd,
        command: exe,
        args,
        provider: selProvider,
        cols: 100,
        rows: 30,
        hive: { id: agent.id, name: agent.name, cwd: agent.cwd, provider: selProvider, isGod: true, role: 'orchestrator (god)' },
      });
      if (!spawnRes.ok) throw new Error(spawnRes.error ?? 'Restart failed.');
      useStore.getState().updateAgent(agent.id, {
        command: command.trim(), provider: selProvider, model: modelPatch,
        status: 'idle', action: 'starting with new engine…',
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const pillBase: CSSProperties = {
    padding: '4px 12px', border: 'none', borderRadius: 'var(--apex-radius-full)',
    fontFamily: 'var(--apex-font-ui)', fontSize: 12, cursor: 'pointer',
  };

  return (
    <div onClick={(e) => e.stopPropagation()} style={{
      marginTop: 12, padding: '14px 16px',
      background: 'color-mix(in srgb, var(--apex-ink-900) 5%, transparent)',
      borderTop: '1px solid var(--apex-cream-300)',
      borderRadius: '0 0 var(--apex-radius-xl) var(--apex-radius-xl)',
      display: 'flex', flexDirection: 'column', gap: 12,
    }}>
      <span style={{ fontFamily: 'var(--apex-font-ui)', fontSize: 11, fontWeight: 700, letterSpacing: '.07em', textTransform: 'uppercase', color: 'var(--apex-ink-500)' }}>
        Configure Legend
      </span>

      {/* Engine row */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <span style={{ fontFamily: 'var(--apex-font-ui)', fontSize: 12, color: 'var(--apex-ink-700)' }}>Engine</span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {engines.map(p => (
            <button key={p.id} onClick={() => changeProvider(p.id)} style={{
              ...pillBase,
              background: selProvider === p.id ? 'var(--apex-ink-900)' : 'var(--apex-cream-100)',
              color: selProvider === p.id ? 'var(--apex-cream-50)' : 'var(--apex-ink-800)',
              boxShadow: selProvider === p.id ? 'none' : 'inset 0 0 0 1px var(--apex-ink-200)',
              fontWeight: selProvider === p.id ? 600 : 400,
            }}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Model row */}
      {models.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <span style={{ fontFamily: 'var(--apex-font-ui)', fontSize: 12, color: 'var(--apex-ink-700)' }}>Model</span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {models.slice(0, 5).map(m => (
              <button key={m.id} onClick={() => setSelModel(prev => prev === m.id ? '' : (m.id ?? ''))} style={{
                ...pillBase,
                background: selModel === m.id ? 'var(--apex-lemon-light)' : 'var(--apex-cream-100)',
                color: selModel === m.id ? 'var(--apex-lemon)' : 'var(--apex-ink-700)',
                boxShadow: selModel === m.id ? 'inset 0 0 0 1.5px var(--apex-lemon)' : 'inset 0 0 0 1px var(--apex-ink-200)',
                fontWeight: selModel === m.id ? 600 : 400,
              }}>
                {m.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <span style={{ fontFamily: 'var(--apex-font-ui)', fontSize: 12, color: 'var(--apex-coral)' }}>{error}</span>}

      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button onClick={onClose} disabled={busy} style={{
          ...pillBase, background: 'var(--apex-cream-100)', color: 'var(--apex-ink-700)',
          boxShadow: 'inset 0 0 0 1px var(--apex-ink-200)', opacity: busy ? 0.5 : 1,
        }}>
          Cancel
        </button>
        <button onClick={() => void applyRestart()} disabled={busy} style={{
          ...pillBase, fontWeight: 600,
          background: busy ? 'var(--apex-ink-500)' : 'var(--apex-ink-900)',
          color: 'var(--apex-cream-50)', cursor: busy ? 'default' : 'pointer',
        }}>
          {busy ? 'Restarting…' : 'Apply & Restart Legend'}
        </button>
      </div>
    </div>
  );
}

// ─── Orchestrator card ───────────────────────────────────────────────────────

function OrchestratorCard({ agent, selected, onSelect }: { agent: Agent; selected: boolean; onSelect: () => void }) {
  const live = ACTIVE.has(agent.status);
  const activity = cleanActivity(agent.action || agent.recentAssistantText || '');
  const model = shortModel(agent.model);
  const glow = STATUS_COLOR[agent.status];
  const [showCfg, setShowCfg] = useState(false);

  return (
    <div
      className="apex-ws-card"
      onClick={onSelect}
      style={{
        '--ws-glow': glow,
        position: 'relative', overflow: 'hidden',
        background: 'var(--apex-cream-100)',
        border: `1px solid ${selected ? 'var(--apex-lemon)' : 'var(--apex-cream-300)'}`,
        borderRadius: 'var(--apex-radius-xl)',
        boxShadow: selected ? '0 0 0 3px var(--apex-lemon-light), var(--apex-shadow-md)' : 'var(--apex-shadow-sm)',
        padding: '18px 22px 0',
        cursor: 'pointer',
        display: 'flex', flexDirection: 'column',
        animation: live ? 'apex-breathe 2.8s ease-in-out infinite' : undefined,
      } as CSSProperties}
    >
      {/* Main content row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 20, paddingBottom: 20 }}>
        <Portrait agent={agent} size="lg" />

        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontFamily: 'var(--apex-font-ui)', fontWeight: 700, fontSize: 18, color: 'var(--apex-ink-900)', letterSpacing: '-.01em' }}>
              {agent.name}
            </span>
            <Pill bg="var(--apex-ink-900)" color="var(--apex-cream-50)">ORCHESTRATOR</Pill>
            <StatusPill status={agent.status} />
            {agent.onHold && <Pill bg="var(--apex-peach-light)" color="var(--apex-peach)">ON HOLD</Pill>}
            <span style={{ flex: 1 }} />
            {/* Configure gear */}
            <button
              onClick={(e) => { e.stopPropagation(); setShowCfg(s => !s); }}
              title="Configure Legend's engine and model"
              style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                width: 28, height: 28, padding: 0, border: 'none', borderRadius: 'var(--apex-radius-md)',
                background: showCfg ? 'var(--apex-lemon-light)' : 'transparent',
                color: showCfg ? 'var(--apex-lemon)' : 'var(--apex-ink-400)',
                cursor: 'pointer', transition: 'background 150ms, color 150ms',
                flexShrink: 0,
              }}
              onMouseEnter={e => { if (!showCfg) { (e.currentTarget as HTMLButtonElement).style.background = 'var(--apex-cream-200)'; (e.currentTarget as HTMLButtonElement).style.color = 'var(--apex-ink-700)'; } }}
              onMouseLeave={e => { if (!showCfg) { (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; (e.currentTarget as HTMLButtonElement).style.color = 'var(--apex-ink-400)'; } }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3"/>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
              </svg>
            </button>
          </div>

          <div style={{ fontFamily: 'var(--apex-font-ui)', fontSize: 13, color: 'var(--apex-ink-700)' }}>
            {roleOf(agent)}
          </div>

          <div style={{
            marginTop: 2,
            fontFamily: 'var(--apex-font-ui)', fontSize: 13, lineHeight: '19px',
            color: activity && live ? 'var(--apex-ink-700)' : 'var(--apex-ink-500)',
            overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
          }}>
            {live ? (activity || 'Working…') : 'Ready for your next request.'}
          </div>

          <div style={{ display: 'flex', gap: 6, marginTop: 2, flexWrap: 'wrap' }}>
            {model && <Pill bg="var(--apex-cream-200)" color="var(--apex-ink-700)">{model}</Pill>}
            {agent.provider && <Pill bg="var(--apex-cream-200)" color="var(--apex-ink-700)">{agent.provider}</Pill>}
          </div>
        </div>

        {agent.contextTokens != null && agent.contextLimit ? (
          <ContextRing used={agent.contextTokens} limit={agent.contextLimit} />
        ) : null}
      </div>

      {showCfg && <LegendConfigPanel agent={agent} onClose={() => setShowCfg(false)} />}

      <ProgressBar agent={agent} height={3} />
    </div>
  );
}

// ─── Worker card ─────────────────────────────────────────────────────────────

function WorkerCard({ agent, selected, onSelect }: { agent: Agent; selected: boolean; onSelect: () => void }) {
  const live = ACTIVE.has(agent.status);
  const blocked = agent.status === 'blocked';
  const activity = cleanActivity(agent.action || agent.recentAssistantText || '');
  const model = shortModel(agent.model);
  const glow = STATUS_COLOR[agent.status];

  const border = blocked ? 'var(--apex-coral)' : selected ? 'var(--apex-lemon)' : 'var(--apex-cream-300)';
  const ring = blocked
    ? '0 0 0 3px var(--apex-coral-light)'
    : selected ? '0 0 0 3px var(--apex-lemon-light)' : null;

  return (
    <div
      className="apex-ws-card"
      onClick={onSelect}
      style={{
        '--ws-glow': glow,
        position: 'relative', overflow: 'hidden',
        background: 'var(--apex-cream-100)',
        border: `1px solid ${border}`,
        borderRadius: 'var(--apex-radius-xl)',
        boxShadow: ring ? `${ring}, var(--apex-shadow-sm)` : 'var(--apex-shadow-sm)',
        padding: '14px 14px 16px',
        cursor: 'pointer',
        display: 'flex', flexDirection: 'column', gap: 10,
        opacity: agent.status === 'ghost' ? 0.7 : 1,
        animation: live && !selected ? 'apex-breathe 2.8s ease-in-out infinite' : undefined,
      } as CSSProperties}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Portrait agent={agent} size="md" />
        <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div style={{
            fontFamily: 'var(--apex-font-ui)', fontWeight: 700, fontSize: 14, color: 'var(--apex-ink-900)',
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', letterSpacing: '-.01em',
          }}>
            {agent.name}
          </div>
          <div style={{
            fontFamily: 'var(--apex-font-ui)', fontSize: 11.5, color: 'var(--apex-ink-500)',
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}>
            {roleOf(agent)}
          </div>
          <div style={{ marginTop: 2 }}><StatusPill status={agent.status} /></div>
        </div>
      </div>

      {blocked && agent.blockReason?.summary ? (
        <div style={{
          fontFamily: 'var(--apex-font-ui)', fontSize: 11.5, lineHeight: '16px', fontWeight: 500,
          color: 'var(--apex-coral)', background: 'var(--apex-coral-light)',
          borderRadius: 'var(--apex-radius-md)', padding: '6px 9px',
          overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
        }}>
          {agent.blockReason.summary}
        </div>
      ) : (
        <div style={{
          fontFamily: 'var(--apex-font-ui)', fontSize: 12.5, lineHeight: '18px', minHeight: 36,
          color: activity && live ? 'var(--apex-ink-700)' : 'var(--apex-ink-500)',
          overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
        }}>
          {live ? (activity || 'Working…') : 'Waiting for work'}
        </div>
      )}

      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', paddingTop: 10, borderTop: '1px solid var(--apex-cream-200)' }}>
        {model && <Pill bg="var(--apex-cream-200)" color="var(--apex-ink-700)">{model}</Pill>}
        {agent.onHold && <Pill bg="var(--apex-lemon-light)" color="var(--apex-lemon)">talking 1:1</Pill>}
        {agent.worktreePath && <Pill bg="var(--apex-cream-200)" color="var(--apex-ink-500)">worktree</Pill>}
      </div>

      <ProgressBar agent={agent} height={3} />
    </div>
  );
}

// ─── Empty state ─────────────────────────────────────────────────────────────

function EmptyState() {
  return (
    <div style={{
      flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      gap: 14, padding: 40, textAlign: 'center',
    }}>
      <div style={{
        width: 72, height: 72, borderRadius: 'var(--apex-radius-xl)',
        background: 'var(--apex-lemon-light)', color: 'var(--apex-lemon)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      </div>
      <div style={{ fontFamily: 'var(--apex-font-ui)', fontSize: 16, fontWeight: 700, color: 'var(--apex-ink-900)' }}>
        Your fleet is empty
      </div>
      <div style={{ fontFamily: 'var(--apex-font-ui)', fontSize: 13, color: 'var(--apex-ink-500)', maxWidth: 320, lineHeight: 1.5 }}>
        Hire an agent from the strip below and it will show up here with its live status, activity and progress.
      </div>
    </div>
  );
}

// ─── Workspace ───────────────────────────────────────────────────────────────

export function ApexWorkspace() {
  const agents = useStore(s => s.agents);
  const selectedId = useStore(s => s.selectedId);
  const select = useStore(s => s.select);
  const [view, setView] = useState<WorkspaceView>('flow');
  // The ⌘K palette switches views from outside.
  useEffect(() => {
    const on = (e: Event) => setView((e as CustomEvent<WorkspaceView>).detail);
    window.addEventListener('apex:view', on);
    return () => window.removeEventListener('apex:view', on);
  }, []);
  const flowMode = view === 'flow';
  const cardsMode = view === 'cards';

  const god = agents.find(a => a.isGod && !a.isAssistant);
  const workers = agents.filter(a => !a.isGod && !a.isAssistant);

  // Attention first: blocked → active → waiting → idle, stable within each band.
  const rank = (a: Agent) =>
    a.status === 'blocked' ? 0 : ACTIVE.has(a.status) ? 1 : a.status === 'waiting' ? 2 : 3;
  const sorted = [...workers].sort((a, b) => rank(a) - rank(b));


  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Scrollable floor */}
      <div style={{
        flex: 1, overflow: 'auto', boxSizing: 'border-box',
        padding: '18px 22px 28px',
        background: 'var(--apex-cream-50)',
        display: 'flex', flexDirection: 'column', gap: 16,
      }}>
        {agents.length === 0 ? <EmptyState /> : (
          <>
            <FleetBar workers={workers} view={view} onView={setView} />

            {flowMode && <FlowGraph god={god} workers={sorted} fill />}
            {view === 'plan' && <PlanView />}
            {view === 'history' && <HistoryTree />}
            {view === 'preview' && <PreviewPanel cwd={god?.cwd ?? sorted[0]?.cwd} />}


            {cardsMode && god && (
              <section>
                <SectionLabel>Orchestrator</SectionLabel>
                <OrchestratorCard agent={god} selected={selectedId === god.id} onSelect={() => select(god.id)} />
              </section>
            )}

            {cardsMode && <section style={{ flex: 1 }}>
              <SectionLabel
                right={<span style={{ fontFamily: 'var(--apex-font-ui)', fontSize: 11.5, color: 'var(--apex-ink-500)' }}>
                  {sorted.length} {sorted.length === 1 ? 'agent' : 'agents'} · sorted by attention
                </span>}
              >
                Team
              </SectionLabel>
              {sorted.length === 0 ? (
                <div style={{
                  border: '1px dashed var(--apex-cream-300)', borderRadius: 'var(--apex-radius-xl)',
                  padding: 28, textAlign: 'center',
                  fontFamily: 'var(--apex-font-ui)', fontSize: 13, color: 'var(--apex-ink-500)',
                }}>
                  No worker agents yet — the orchestrator will hire as work comes in, or add one from the strip below.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 12 }}>
                  {sorted.map(agent => (
                    <WorkerCard key={agent.id} agent={agent} selected={selectedId === agent.id} onSelect={() => select(agent.id)} />
                  ))}
                </div>
              )}
            </section>}
          </>
        )}
      </div>

    </div>
  );
}
