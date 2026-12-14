/**
 * FlowGraph — live node view of the hive: You → Legend → Anchors.
 *
 * One SVG in a fixed 1000-wide viewBox that scales to the panel. Edges animate
 * (dash march + travelling packets) only while data is actually moving: your
 * request into the Legend while it works, a task out to an Anchor while that
 * Anchor works, and a result back once the Anchor has finished.
 */
import { MASCOT_SHADOW } from '@/components/SpritePortrait';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useStore, type Agent } from '@/store/store';
import type { StatusKind } from '@/components/PixelBadge';
import { picoSvg, pinSvg, mascotRole, mascotState } from '@/components/mascot';
import { pinColor } from '@/scene/office/cast';

const ACTIVE = new Set<StatusKind>(['working', 'thinking', 'typing', 'compacting', 'looping']);
/** How long the green return edge animates after a real done signal. */
const RETURN_ANIM_MS = 8000;

const STATUS_COLOR: Record<StatusKind, string> = {
  idle: 'var(--apex-status-idle)', thinking: 'var(--apex-status-thinking)',
  working: 'var(--apex-status-working)', waiting: 'var(--apex-status-waiting)',
  blocked: 'var(--apex-status-blocked)', success: 'var(--apex-status-success)',
  ghost: 'var(--apex-status-ghost)', compacting: 'var(--apex-status-compacting)',
  looping: 'var(--apex-status-looping)', typing: 'var(--apex-status-typing)',
};
const STATUS_LABEL: Record<StatusKind, string> = {
  idle: 'Idle', thinking: 'Thinking', working: 'Working', waiting: 'Waiting',
  blocked: 'Needs you', success: 'Done', ghost: 'Offline',
  compacting: 'Compacting', looping: 'Looping', typing: 'Typing',
};

const BACK = 'var(--apex-mint)';
const IDLE_EDGE = 'var(--apex-cream-300)';
const UI = 'var(--apex-font-ui)';
const MONO = 'var(--apex-font-mono)';

const W = 1000;
const NODE_W = 224;
const NODE_H = 76;
const LEGEND_W = 252;
const PER_ROW = 4;
const R = 12; // corner radius of the tree's elbows

function clip(text: string | undefined, n: number): string {
  const t = (text ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

/** 'opencode/mimo-v2.6-flash-free' → 'mimo-v2.6-flash · free'. */
function modelLabel(model?: string): string {
  if (!model) return 'default model';
  const leaf = (model.split('/').pop() ?? model).replace(/^claude-/, '');
  return leaf.endsWith('-free') ? `${leaf.slice(0, -5)} · free` : leaf;
}

/** Org-chart branch: down from (x1,y1) to the trunk at `ty`, across, then down
 *  to (x2,y2), with rounded elbows. */
function branch(x1: number, y1: number, ty: number, x2: number, y2: number): string {
  if (Math.abs(x2 - x1) < 1) return `M ${x1} ${y1} V ${y2}`;
  const dir = x2 > x1 ? 1 : -1;
  const r = Math.min(R, Math.abs(x2 - x1) / 2);
  return `M ${x1} ${y1} V ${ty - r} Q ${x1} ${ty} ${x1 + dir * r} ${ty} H ${x2 - dir * r} Q ${x2} ${ty} ${x2} ${ty + r} V ${y2}`;
}

/** The same branch walked the other way, for results travelling back up. */
function branchBack(x1: number, y1: number, ty: number, x2: number, y2: number): string {
  if (Math.abs(x2 - x1) < 1) return `M ${x2} ${y2} V ${y1}`;
  const dir = x2 > x1 ? 1 : -1;
  const r = Math.min(R, Math.abs(x2 - x1) / 2);
  return `M ${x2} ${y2} V ${ty + r} Q ${x2} ${ty} ${x2 - dir * r} ${ty} H ${x1 + dir * r} Q ${x1} ${ty} ${x1} ${ty - r} V ${y1}`;
}

function Wire({ id, d, color, live }: { id: string; d: string; color: string; live: boolean }) {
  if (!live) return <path d={d} fill="none" strokeWidth={1.5} strokeLinecap="round" style={{ stroke: IDLE_EDGE }} />;
  return (
    <g>
      <path d={d} fill="none" strokeWidth={6} strokeLinecap="round" style={{ stroke: color, opacity: 0.12 }} />
      <path id={id} d={d} fill="none" strokeWidth={2} strokeLinecap="round" strokeDasharray="2 7"
        style={{ stroke: color, animation: 'apex-flow-dash 0.9s linear infinite' }} />
      <circle r={4} style={{ fill: color }}>
        <animateMotion dur="1.8s" repeatCount="indefinite" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines=".45 0 .55 1">
          <mpath href={`#${id}`} />
        </animateMotion>
      </circle>
    </g>
  );
}

/** An agent's mascot, drawn inside the graph at (x, y) and `size` px. */
function Mascot({ agent, x, y, size }: { agent: Agent; x: number; y: number; size: number }) {
  const st = mascotState(agent.status);
  const svg = agent.isGod
    ? picoSvg(st, size)
    : pinSvg(mascotRole(agent.character, `${agent.name}\n${agent.description ?? ''}`), st, size, pinColor(agent.character));
  // Static SVG built from our own constants (components/mascot.ts).
  return <g transform={`translate(${x} ${y})`} style={{ filter: MASCOT_SHADOW }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

function Node({ x, y, w, agent, color, note, selected, onClick }: {
  x: number; y: number; w: number; agent: Agent; color: string;
  /** Third line: what it is doing now, or what it just did. */
  note?: { text: string; tone?: string };
  selected: boolean; onClick: () => void;
}) {
  const live = ACTIVE.has(agent.status);
  const tone = STATUS_COLOR[agent.status];
  const status = STATUS_LABEL[agent.status];
  const tx = 62;
  const chars = Math.floor((w - tx - 14) / 6.2);
  return (
    <g transform={`translate(${x - w / 2} ${y - NODE_H / 2})`} onClick={onClick} style={{ cursor: 'pointer' }}>
      {(live || selected) && (
        <rect x={-3} y={-3} width={w + 6} height={NODE_H + 6} rx={17} fill="none" strokeWidth={live ? 3 : 2}
          style={{ stroke: color, opacity: live ? undefined : 0.35, animation: live ? 'apex-flow-pulse 2s ease-in-out infinite' : undefined }} />
      )}
      <rect width={w} height={NODE_H} rx={14}
        style={{ fill: 'var(--apex-paper-100, var(--apex-cream-100))', stroke: selected ? color : 'var(--apex-cream-300)', strokeWidth: selected ? 1.5 : 1, filter: 'drop-shadow(0 1px 2px rgba(15,24,41,.08))' }} />
      <Mascot agent={agent} x={12} y={(NODE_H - 40) / 2} size={40} />
      <text x={tx} y={25} fontSize={14} fontWeight={600} style={{ fill: 'var(--apex-ink-900)', fontFamily: UI }}>
        {clip(agent.name, Math.floor(chars * 0.85))}
      </text>
      <circle cx={tx + 3.5} cy={40.5} r={3.5} style={{ fill: tone }} />
      <text x={tx + 12} y={44} fontSize={11} style={{ fontFamily: UI }}>
        <tspan fontWeight={600} style={{ fill: 'var(--apex-ink-700)' }}>{status}</tspan>
        <tspan style={{ fill: 'var(--apex-ink-500)' }}>{`  ·  ${clip(modelLabel(agent.model), Math.max(8, chars - status.length - 6))}`}</tspan>
      </text>
      {note?.text && (
        <text x={tx} y={62} fontSize={10.5} style={{ fill: note.tone ?? 'var(--apex-ink-500)', fontFamily: note.tone ? UI : MONO, fontWeight: note.tone && note.tone !== 'var(--apex-ink-500)' ? 600 : 400 }}>
          {clip(note.text, chars)}
        </text>
      )}
    </g>
  );
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 1.25;

function ZoomBtn({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} disabled={disabled} className="apex-tip" data-tip={label} aria-label={label} style={{
      width: 28, height: 26, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      border: 'none', background: 'transparent', padding: 0,
      color: disabled ? 'var(--apex-ink-300)' : 'var(--apex-ink-700)', cursor: disabled ? 'default' : 'pointer',
    }}>
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">{children}</svg>
    </button>
  );
}

export function FlowGraph({ god, workers, fill }: { god?: Agent; workers: Agent[]; /** Grow to fill the panel's height. */ fill?: boolean }) {
  const selectedId = useStore((s) => s.selectedId);
  const select = useStore((s) => s.select);
  // Re-render once a second so a return edge stops animating on time.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  /** Result is "sent" only after the Anchor's REAL act:done reached the Legend
   *  (main's done-scan → doneAt) — never inferred from idle status, which a
   *  freshly spawned Anchor also has. */
  const resultSent = (w: Agent) => !!w.doneAt && !ACTIVE.has(w.status);

  const youY = 30;
  const legendY = 128;
  const legendBottom = legendY + NODE_H / 2;
  const rowsTop = legendBottom + 104;
  const rowGap = NODE_H + 70;
  const rows = Math.max(1, Math.ceil(workers.length / PER_ROW));
  const H = rowsTop + (rows - 1) * rowGap + NODE_H / 2 + 24;
  const cx = W / 2;
  const legendColor = '#7AA2FF';

  const working = workers.filter((w) => ACTIVE.has(w.status)).length;
  const legendLive = god ? ACTIVE.has(god.status) : false;

  const slots = workers.map((w, i) => {
    const row = Math.floor(i / PER_ROW);
    const inRow = Math.min(PER_ROW, workers.length - row * PER_ROW);
    const col = i % PER_ROW;
    const gap = 26;
    const rowW = inRow * NODE_W + (inRow - 1) * gap;
    const x = cx - rowW / 2 + NODE_W / 2 + col * (NODE_W + gap);
    const y = rowsTop + row * rowGap;
    return { w, x, y, trunk: y - NODE_H / 2 - 30 };
  });

  // Crop the view to what is drawn, so a small team fills the panel instead of
  // sitting in the middle of a fixed 1000-wide canvas.
  const xs = [cx - LEGEND_W / 2, cx + LEGEND_W / 2, ...slots.flatMap(({ x }) => [x - NODE_W / 2, x + NODE_W / 2])];
  const vx = Math.min(...xs) - 24;
  const vw = Math.max(...xs) + 24 - vx;

  // Zoom (1 = fit) + pan, both in viewBox units, applied by shrinking the
  // viewBox around the fitted view's centre.
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);
  const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));
  const clampPan = (p: { x: number; y: number }, z: number) => {
    // Allow panning until the view's centre reaches the drawing's edge.
    const mx = z > 1 ? vw / 2 : vw * (1 - z) / 2;
    const my = z > 1 ? H / 2 : H * (1 - z) / 2;
    return { x: Math.max(-Math.abs(mx), Math.min(Math.abs(mx), p.x)), y: Math.max(-Math.abs(my), Math.min(Math.abs(my), p.y)) };
  };
  const zoomTo = (z: number) => {
    const nz = clampZoom(z);
    setZoom(nz);
    setPan((p) => (nz === 1 ? { x: 0, y: 0 } : clampPan(p, nz)));
  };
  const resetZoom = () => { setZoom(1); setPan({ x: 0, y: 0 }); };
  const zw = vw / zoom;
  const zh = H / zoom;
  const zx = vx + vw / 2 + pan.x - zw / 2;
  const zy = H / 2 + pan.y - zh / 2;
  /** viewBox units per screen pixel (preserveAspectRatio "meet"). */
  const unitsPerPx = () => {
    const el = svgRef.current;
    if (!el || !el.clientWidth || !el.clientHeight) return 1;
    return Math.max(zw / el.clientWidth, zh / el.clientHeight);
  };
  // ⌘/Ctrl + wheel (and trackpad pinch, which arrives as ctrl+wheel) zooms.
  // Needs a non-passive listener to stop the page from zooming/scrolling.
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => {
        const nz = clampZoom(z * Math.exp(-e.deltaY * 0.01));
        if (nz === 1) setPan({ x: 0, y: 0 });
        return nz;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (zoom === 1 || e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false };
  };
  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) { d.moved = true; e.currentTarget.setPointerCapture(e.pointerId); }
    const k = unitsPerPx();
    setPan(clampPan({ x: d.px - dx * k, y: d.py - dy * k }, zoom));
  };
  const endDrag = () => {
    // Keep `moved` for the click that follows, so a pan doesn't open an agent.
    setTimeout(() => { drag.current = null; }, 0);
  };

  return (
    <section style={{
      background: 'var(--apex-cream-50)', border: '1px solid var(--apex-cream-300)',
      borderRadius: 'var(--apex-radius-xl)', overflow: 'hidden',
      ...(fill ? { flex: 1, minHeight: 360, display: 'flex', flexDirection: 'column' as const } : null),
    }}>
      <style>{`
        @keyframes apex-flow-dash { to { stroke-dashoffset: -18; } }
        @keyframes apex-flow-pulse { 0%,100% { opacity: .18; } 50% { opacity: .55; } }
      `}</style>

      <header style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 18px 4px', fontFamily: UI }}>
        <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--apex-ink-900)' }}>Live flow</span>
        <span style={{
          fontSize: 11.5, fontWeight: 500, padding: '2px 8px', borderRadius: 'var(--apex-radius-full)',
          background: working ? 'color-mix(in srgb, var(--apex-status-working) 16%, transparent)' : 'var(--apex-cream-200)',
          color: working ? 'var(--apex-ink-900)' : 'var(--apex-ink-500)', whiteSpace: 'nowrap',
        }}>
          {workers.length === 0 ? 'No anchors yet' : working ? `${working} of ${workers.length} working` : `${workers.length} ${workers.length === 1 ? 'anchor' : 'anchors'} · all quiet`}
        </span>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 11.5, color: 'var(--apex-ink-500)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>
          {zoom > 1 ? 'Drag to pan · ⌘ + scroll to zoom' : 'Click an agent to open it'}
        </span>
        <div role="group" aria-label="Zoom" style={{
          display: 'inline-flex', alignItems: 'center', flexShrink: 0,
          border: '1px solid var(--apex-cream-300)', borderRadius: 'var(--apex-radius-full)',
          background: 'var(--apex-paper-100, var(--apex-cream-100))', overflow: 'hidden',
        }}>
          <ZoomBtn label="Zoom out" disabled={zoom <= ZOOM_MIN} onClick={() => zoomTo(zoom / ZOOM_STEP)}>
            <path d="M5 12h14" />
          </ZoomBtn>
          <button onClick={resetZoom} className="apex-tip" data-tip="Fit to view" aria-label="Fit to view" style={{
            minWidth: 46, height: 26, padding: '0 4px', border: 'none', cursor: 'pointer',
            borderLeft: '1px solid var(--apex-cream-300)', borderRight: '1px solid var(--apex-cream-300)',
            background: 'transparent', color: 'var(--apex-ink-700)', fontFamily: UI, fontSize: 11.5,
            fontVariantNumeric: 'tabular-nums',
          }}>{Math.round(zoom * 100)}%</button>
          <ZoomBtn label="Zoom in" disabled={zoom >= ZOOM_MAX} onClick={() => zoomTo(zoom * ZOOM_STEP)}>
            <path d="M5 12h14M12 5v14" />
          </ZoomBtn>
        </div>
      </header>

      <div style={{ padding: '4px 12px 8px', ...(fill ? { flex: 1, minHeight: 0, display: 'flex', alignItems: 'center' } : null) }}>
        {/* In fill mode the graph scales to fit the space both ways and sits
            centred, a little above the middle, instead of hugging the top. */}
        <svg ref={svgRef} viewBox={`${zx} ${zy} ${zw} ${zh}`} preserveAspectRatio="xMidYMid meet"
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}
          onClickCapture={(e) => { if (drag.current?.moved) e.stopPropagation(); }}
          onDoubleClick={(e) => { if (e.target === e.currentTarget) resetZoom(); }}
          style={{
            width: '100%', height: fill ? '100%' : 'auto', maxHeight: fill ? H * 1.9 : undefined, display: 'block',
            overflow: zoom === 1 ? 'visible' : 'hidden', touchAction: 'none',
            cursor: zoom > 1 ? (drag.current?.moved ? 'grabbing' : 'grab') : undefined,
          }}>
          {/* You → Legend */}
          {god && (
            <Wire id="e-you" d={`M ${cx} ${youY + 14} V ${legendY - NODE_H / 2 - 2}`} color={legendColor} live={legendLive} />
          )}
          {/* Legend → Anchors: idle wires first, live ones on top. */}
          {god && [false, true].map((layer) => slots.map(({ w, x, y, trunk }) => {
            const out = ACTIVE.has(w.status);
            const back = !out && resultSent(w) && now - (w.doneAt ?? 0) < RETURN_ANIM_MS;
            const live = out || back;
            if (live !== layer) return null;
            const top = y - NODE_H / 2 - 2;
            const d = back ? branchBack(cx, legendBottom, trunk, x, top) : branch(cx, legendBottom, trunk, x, top);
            return <Wire key={`${w.id}-${layer}`} id={`e-${w.id}`} d={d} color={back ? BACK : pinColor(w.character)} live={live} />;
          }))}
          {god && workers.length === 0 && (
            <path d={`M ${cx} ${legendBottom} V ${rowsTop - NODE_H / 2 - 2}`} fill="none" strokeWidth={1.5}
              strokeDasharray="3 6" strokeLinecap="round" style={{ stroke: 'var(--apex-ink-300)' }} />
          )}

          {/* You */}
          <g transform={`translate(${cx} ${youY})`}>
            <rect x={-38} y={-14} width={76} height={28} rx={14}
              style={{ fill: 'var(--apex-paper-100, var(--apex-cream-100))', stroke: 'var(--apex-cream-300)' }} />
            <g transform="translate(-22 -7)" style={{ fill: 'none', stroke: 'var(--apex-ink-700)', strokeWidth: 1.6, strokeLinecap: 'round' }}>
              <circle cx={7} cy={4.5} r={3.2} />
              <path d="M1.2 14c.8-3.2 3.2-5 5.8-5s5 1.8 5.8 5" />
            </g>
            <text x={8} textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={600}
              style={{ fill: 'var(--apex-ink-900)', fontFamily: UI }}>You</text>
          </g>
          {legendLive && (
            <text x={cx + 12} y={(youY + 14 + legendY - NODE_H / 2) / 2 + 4} fontSize={10.5}
              style={{ fill: 'var(--apex-ink-500)', fontFamily: UI }}>your request</text>
          )}

          {god && (
            <Node x={cx} y={legendY} w={LEGEND_W} agent={god} color={legendColor}
              note={{ text: legendLive ? clip(god.action || god.recentAssistantText, 60) || 'Planning the work' : 'Orchestrator', tone: 'var(--apex-ink-500)' }}
              selected={selectedId === god.id} onClick={() => select(god.id)} />
          )}

          {slots.map(({ w, x, y }) => {
            const isWorking = ACTIVE.has(w.status);
            const task = (w.description || '').replace(/^\s*(objective|task)\s*:\s*/i, '');
            const note = resultSent(w) ? { text: '✓ Result sent', tone: 'var(--apex-status-success)' }
              : isWorking ? { text: w.action || w.recentAssistantText || task || 'Working' }
              : task ? { text: task } : undefined;
            return (
              <Node key={w.id} x={x} y={y} w={NODE_W} agent={w} color={pinColor(w.character)} note={note}
                selected={selectedId === w.id} onClick={() => select(w.id)} />
            );
          })}

          {god && workers.length === 0 && (
            <g>
              <rect x={cx - NODE_W / 2} y={rowsTop - NODE_H / 2} width={NODE_W} height={NODE_H} rx={14}
                strokeDasharray="4 5" style={{ fill: 'transparent', stroke: 'var(--apex-ink-300)' }} />
              <text x={cx} y={rowsTop - 4} textAnchor="middle" fontSize={12.5} fontWeight={600}
                style={{ fill: 'var(--apex-ink-700)', fontFamily: UI }}>No anchors yet</text>
              <text x={cx} y={rowsTop + 14} textAnchor="middle" fontSize={11}
                style={{ fill: 'var(--apex-ink-500)', fontFamily: UI }}>Ask the Legend to split up the work</text>
            </g>
          )}
        </svg>
      </div>
    </section>
  );
}
