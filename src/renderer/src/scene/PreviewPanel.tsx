/**
 * PreviewPanel — see the work, not the terminal.
 *
 * Right: the project's app running live (its own dev server, started from here,
 * or a built-in static server for a plain index.html site), auto-reloading as
 * the agents write code. Desktop / phone width toggle.
 * Left: the files the agents changed most recently, newest first; click one to
 * read it (markdown rendered, code shown as-is).
 *
 * Main side: src/main/preview.ts. Polls status + changed files every 3s.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { MarkdownPreview } from '@/markdown/MarkdownPreview';
import { useStore } from '@/store/store';
import { isComposingKey } from '@shared/imeGuard';

type PickResult = Awaited<ReturnType<Window['apex']['previewPick']>>;
type PickTarget = Exclude<PickResult, null | { error: string }>;

const UI = 'var(--apex-font-ui)';
const MONO = 'var(--apex-font-mono)';
const POLL_MS = 3000;
const FRESH_MS = 90_000;

interface PreviewStatus {
  running: boolean; starting: boolean; url: string | null; command: string | null; log: string[]; error: string | null;
}
interface ChangedFile { rel: string; mtime: number; size: number; git?: string }

function ago(ts: number): string {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

function Btn({ onClick, children, primary, disabled, title }: {
  onClick: () => void; children: ReactNode; primary?: boolean; disabled?: boolean; title?: string;
}) {
  return (
    <button onClick={onClick} disabled={disabled} title={title} style={{
      display: 'inline-flex', alignItems: 'center', gap: 6, height: 30, padding: '0 12px',
      border: 'none', borderRadius: 'var(--apex-radius-md)', cursor: disabled ? 'default' : 'pointer',
      fontFamily: UI, fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap',
      background: primary ? 'var(--apex-lemon)' : 'var(--apex-cream-200)',
      color: primary ? 'var(--apex-on-accent)' : 'var(--apex-ink-800)',
      boxShadow: primary ? 'none' : 'var(--apex-shadow-sm)',
      opacity: disabled ? 0.5 : 1,
      transition: 'background 100ms ease-out, opacity 100ms ease-out',
    }}>{children}</button>
  );
}

const ICON = {
  point: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4l7 17 2.5-7.5L21 11z" /></svg>,
  play: <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z" /></svg>,
  stop: <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2" /></svg>,
  reload: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>,
  out: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>,
  file: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></svg>,
};

function FileViewer({ cwd, rel, onClose }: { cwd: string; rel: string; onClose: () => void }) {
  const [content, setContent] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    setContent(null); setErr('');
    const load = () => window.apex.readFile(cwd, rel).then((r) => {
      if (!alive) return;
      if (r.ok) setContent(r.content); else setErr(r.error);
    });
    void load();
    const t = window.setInterval(load, POLL_MS);
    return () => { alive = false; window.clearInterval(t); };
  }, [cwd, rel]);
  const isMd = /\.(md|markdown)$/i.test(rel);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: '1px solid var(--apex-cream-300)' }}>
        <span style={{ color: 'var(--apex-ink-500)' }}>{ICON.file}</span>
        <span style={{ fontFamily: MONO, fontSize: 12.5, color: 'var(--apex-ink-900)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rel}</span>
        <span style={{ flex: 1 }} />
        <Btn onClick={onClose}>Back to preview</Btn>
      </div>
      <div style={{ flex: 1, overflow: 'auto', background: 'var(--apex-paper-100)' }}>
        {err ? <div style={{ padding: 16, fontFamily: UI, fontSize: 13, color: 'var(--apex-coral)' }}>{err}</div>
          : content === null ? <div style={{ padding: 16, fontFamily: UI, fontSize: 13, color: 'var(--apex-ink-500)' }}>Loading…</div>
          : isMd ? <div style={{ padding: '8px 20px' }}><MarkdownPreview source={content} baseRel={rel} root={cwd} /></div>
          : (
            <pre style={{ margin: 0, padding: '12px 0', fontFamily: MONO, fontSize: 12.5, lineHeight: '20px', color: 'var(--apex-ink-800)' }}>
              {content.split('\n').map((line, i) => (
                <div key={i} style={{ display: 'flex' }}>
                  <span style={{ width: 48, flexShrink: 0, textAlign: 'right', paddingRight: 14, color: 'var(--apex-ink-400)', userSelect: 'none' }}>{i + 1}</span>
                  <span style={{ whiteSpace: 'pre', paddingRight: 16 }}>{line || ' '}</span>
                </div>
              ))}
            </pre>
          )}
      </div>
    </div>
  );
}

export function PreviewPanel({ cwd }: { cwd?: string }) {
  const [status, setStatus] = useState<PreviewStatus | null>(null);
  const [files, setFiles] = useState<ChangedFile[]>([]);
  const [openRel, setOpenRel] = useState<string | null>(null);
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
  const [showLog, setShowLog] = useState(false);
  const [frameKey, setFrameKey] = useState(0);
  const [, tick] = useState(0);
  const lastNewest = useRef(0);
  const [picking, setPicking] = useState(false);
  const [target, setTarget] = useState<PickTarget | null>(null);
  const [pickNote, setPickNote] = useState('');

  const refresh = useCallback(async () => {
    if (!cwd) return;
    const [st, fl] = await Promise.all([window.apex.previewStatus(cwd), window.apex.previewChangedFiles(cwd)]);
    setStatus(st);
    setFiles(fl);
    tick((n) => n + 1);
    // Static server has no hot reload: reload the frame when files change.
    const newest = fl[0]?.mtime ?? 0;
    if (st?.command === 'built-in static server' && lastNewest.current && newest > lastNewest.current) setFrameKey((k) => k + 1);
    lastNewest.current = newest;
  }, [cwd]);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(t);
  }, [refresh]);

  if (!cwd) {
    return <Empty>Open a project first — the preview runs the app in your project folder.</Empty>;
  }

  const start = async () => { setStatus(await window.apex.previewStart(cwd)); setShowLog(false); };
  const stop = async () => { await window.apex.previewStop(cwd); void refresh(); };
  const running = !!status?.running && !!status.url;
  const starting = !!status?.starting;

  // Point & edit: the picker runs inside the preview; a click resolves here.
  const point = async () => {
    if (!status?.url) return;
    if (picking) { void window.apex.previewPickCancel(status.url); return; }
    setTarget(null); setPickNote(''); setPicking(true);
    const live = useStore.getState().agents.filter((a) => a.ptyId && !a.isGod).map((a) => a.id);
    const r = await window.apex.previewPick(status.url, cwd, live).catch((e: Error) => ({ error: e.message }));
    setPicking(false);
    if (!r) return;
    if ('error' in r) { setPickNote(r.error); return; }
    setTarget(r);
  };

  const card: CSSProperties = {
    background: 'var(--apex-cream-100)', borderRadius: 'var(--apex-radius-xl)', boxShadow: 'var(--apex-shadow-sm)',
    overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 560, flex: 1,
  };

  return (
    <div style={card}>
      {/* toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderBottom: '1px solid var(--apex-cream-300)', flexWrap: 'wrap' }}>
        <span style={{ fontFamily: UI, fontSize: 14, fontWeight: 600, color: 'var(--apex-ink-900)', marginRight: 6 }}>Preview</span>
        {running || starting
          ? <Btn onClick={stop}>{ICON.stop} Stop</Btn>
          : <Btn primary onClick={start}>{ICON.play} Run app</Btn>}
        <div style={{
          flex: 1, minWidth: 200, height: 30, display: 'flex', alignItems: 'center', gap: 8, padding: '0 10px',
          background: 'var(--apex-cream-50)', borderRadius: 'var(--apex-radius-md)', boxShadow: 'var(--apex-shadow-sm)',
          fontFamily: MONO, fontSize: 12, color: 'var(--apex-ink-600)', overflow: 'hidden', whiteSpace: 'nowrap',
        }}>
          <span style={{
            width: 7, height: 7, borderRadius: '50%', flexShrink: 0,
            background: running ? 'var(--apex-status-success)' : starting ? 'var(--apex-status-working)' : status?.error ? 'var(--apex-coral)' : 'var(--apex-status-idle)',
          }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {running ? status!.url : starting ? `Starting… ${status?.command ?? ''}` : status?.error ? 'Not running' : 'Not running — press Run app'}
          </span>
        </div>
        <Btn primary={picking} onClick={() => void point()} disabled={!running || !!openRel}
          title={picking ? 'Click something in the preview (Esc to cancel)' : 'Click something in the preview and say what to change'}>
          {ICON.point} {picking ? 'Click an element…' : 'Point & edit'}
        </Btn>
        <Btn onClick={() => setFrameKey((k) => k + 1)} disabled={!running} title="Reload">{ICON.reload}</Btn>
        <Btn onClick={() => status?.url && void window.apex.openExternal(status.url)} disabled={!running} title="Open in your browser">{ICON.out} Browser</Btn>
        <div role="radiogroup" style={{ display: 'flex', padding: 2, gap: 2, borderRadius: 8, background: 'var(--apex-cream-200)' }}>
          {(['desktop', 'phone'] as const).map((d) => (
            <button key={d} role="radio" aria-checked={device === d} onClick={() => setDevice(d)} style={{
              padding: '4px 10px', border: 'none', borderRadius: 6, cursor: 'pointer', fontFamily: UI, fontSize: 12,
              fontWeight: device === d ? 600 : 500,
              background: device === d ? 'var(--apex-cream-100)' : 'transparent',
              color: device === d ? 'var(--apex-ink-900)' : 'var(--apex-ink-500)',
              boxShadow: device === d ? 'var(--apex-shadow-sm)' : 'none',
            }}>{d === 'desktop' ? 'Desktop' : 'Phone'}</button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', flex: 1, minHeight: 0 }}>
        {/* changed files */}
        <div style={{ borderRight: '1px solid var(--apex-cream-300)', overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '10px 14px 6px', fontFamily: UI, fontSize: 11, fontWeight: 600, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--apex-ink-500)' }}>
            Changed files
          </div>
          {files.length === 0 && (
            <div style={{ padding: '6px 14px', fontFamily: UI, fontSize: 12.5, color: 'var(--apex-ink-500)' }}>No files in this project yet.</div>
          )}
          {files.map((f) => {
            const parts = f.rel.split(/[\\/]/);
            const name = parts.pop()!;
            const dir = parts.join('/');
            const fresh = Date.now() - f.mtime < FRESH_MS;
            const on = openRel === f.rel;
            return (
              <button key={f.rel} onClick={() => setOpenRel(f.rel)} title={f.rel} style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px', border: 'none', textAlign: 'left',
                cursor: 'pointer', background: on ? 'var(--apex-lemon-light)' : 'transparent',
                boxShadow: on ? 'inset 2px 0 0 var(--apex-lemon)' : 'none',
              }}>
                <span style={{ color: fresh ? 'var(--apex-lemon)' : 'var(--apex-ink-400)', flexShrink: 0 }}>{ICON.file}</span>
                <span style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontFamily: UI, fontSize: 13, fontWeight: 500, color: 'var(--apex-ink-900)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                  {dir && <span style={{ fontFamily: MONO, fontSize: 10.5, color: 'var(--apex-ink-500)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{dir}</span>}
                </span>
                {f.git && (
                  <span style={{
                    fontFamily: MONO, fontSize: 10, fontWeight: 600, padding: '0 5px', borderRadius: 4,
                    color: f.git === 'new' ? 'var(--apex-mint)' : 'var(--apex-peach)',
                    background: f.git === 'new' ? 'var(--apex-mint-light)' : 'var(--apex-peach-light)',
                  }}>{f.git === 'new' ? 'NEW' : f.git}</span>
                )}
                <span style={{ fontFamily: MONO, fontSize: 10.5, color: fresh ? 'var(--apex-lemon)' : 'var(--apex-ink-400)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                  {ago(f.mtime)}
                </span>
              </button>
            );
          })}
        </div>

        {/* preview / file */}
        <div style={{ minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'var(--apex-cream-50)' }}>
          {openRel ? (
            <FileViewer cwd={cwd} rel={openRel} onClose={() => setOpenRel(null)} />
          ) : running ? (
            <div style={{ position: 'relative', flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'stretch', padding: device === 'phone' ? 16 : 0 }}>
              {target && <EditRequest target={target} onClose={() => setTarget(null)} />}
              {!target && pickNote && (
                <div style={{ position: 'absolute', left: 16, bottom: 16, padding: '8px 12px', borderRadius: 8, background: 'var(--apex-cream-100)', boxShadow: 'var(--apex-shadow-lg)', fontFamily: UI, fontSize: 12.5, color: 'var(--apex-coral)' }}>{pickNote}</div>
              )}
              <iframe
                key={frameKey}
                src={status!.url!}
                title="App preview"
                sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups"
                style={{
                  border: 'none', background: '#fff',
                  width: device === 'phone' ? 390 : '100%', height: '100%', minHeight: 500,
                  borderRadius: device === 'phone' ? 20 : 0,
                  boxShadow: device === 'phone' ? 'var(--apex-shadow-lg)' : 'none',
                }}
              />
            </div>
          ) : (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 30, textAlign: 'center' }}>
              <div style={{ fontFamily: UI, fontSize: 16, fontWeight: 600, color: 'var(--apex-ink-900)' }}>
                {starting ? 'Starting your app…' : status?.error ? 'The app isn’t running' : 'See your app live'}
              </div>
              <div style={{ fontFamily: UI, fontSize: 13, color: 'var(--apex-ink-500)', maxWidth: 420, lineHeight: 1.55 }}>
                {starting ? 'Installing and starting the dev server. This can take a minute the first time.'
                  : status?.error ? status.error
                  : 'Run app starts this project’s dev server (npm run dev / npm start, or a simple server for a plain HTML site) and shows it here. It reloads as the agents change code.'}
              </div>
              {!starting && <Btn primary onClick={start}>{ICON.play} Run app</Btn>}
              {(status?.log.length ?? 0) > 0 && (
                <button onClick={() => setShowLog((v) => !v)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontFamily: UI, fontSize: 12, color: 'var(--apex-lemon)' }}>
                  {showLog ? 'Hide server log' : 'Show server log'}
                </button>
              )}
              {showLog && (
                <pre style={{
                  margin: 0, maxWidth: '100%', maxHeight: 260, overflow: 'auto', textAlign: 'left', padding: 12,
                  background: 'var(--apex-paper-100)', borderRadius: 'var(--apex-radius-md)', boxShadow: 'var(--apex-shadow-sm)',
                  fontFamily: MONO, fontSize: 11.5, lineHeight: '18px', color: 'var(--apex-ink-700)', whiteSpace: 'pre-wrap',
                }}>{status!.log.join('\n')}</pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** The "what should change?" box after you pick something in the preview. */
function EditRequest({ target, onClose }: { target: PickTarget; onClose: () => void }) {
  const agents = useStore((s) => s.agents);
  const enqueueMessage = useStore((s) => s.enqueueMessage);
  const [text, setText] = useState('');
  const [to, setTo] = useState(target.agentId);
  const [sent, setSent] = useState('');
  const options = agents.filter((a) => a.ptyId);
  const toName = options.find((a) => a.id === to)?.name ?? target.agentName;
  const { pick } = target;
  const what = `<${pick.tag}>${pick.text ? ` “${pick.text.length > 60 ? `${pick.text.slice(0, 59)}…` : pick.text}”` : ''}`;

  const send = () => {
    const ask = text.trim();
    if (!ask) return;
    const body = [
      `Change request from the live preview: ${ask}`,
      '',
      `Element: ${pick.selector}${pick.id ? ` (id "${pick.id}")` : ''}`,
      pick.text ? `Its text: "${pick.text}"` : '',
      target.file ? `Most likely source: ${target.file}${target.line ? `:${target.line}` : ''}` : 'Source file: not found automatically — search the project for it.',
      `HTML: ${pick.html}`,
      '',
      'Make the change, keep the rest as is, and say in one line what you changed.',
    ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
    enqueueMessage(to, body);
    setSent(`Sent to ${toName}`);
    window.setTimeout(onClose, 1400);
  };

  return (
    <div style={{
      position: 'absolute', left: 16, right: 16, bottom: 16, zIndex: 5, maxWidth: 560, margin: '0 auto',
      display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 'var(--apex-radius-lg)',
      background: 'var(--apex-cream-100)', boxShadow: 'var(--apex-shadow-lg), 0 0 0 1px var(--apex-cream-300)',
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ fontFamily: UI, fontSize: 13, fontWeight: 600, color: 'var(--apex-ink-900)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{what}</span>
          <span style={{ fontFamily: MONO, fontSize: 11.5, color: target.file ? 'var(--apex-ink-600)' : 'var(--apex-ink-400)' }}>
            {target.file ? `${target.file}${target.line ? `:${target.line}` : ''}` : 'source file not found — the agent will look for it'}
          </span>
        </div>
        <button onClick={onClose} aria-label="Close" style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--apex-ink-500)', fontSize: 16, lineHeight: 1, padding: 2 }}>×</button>
      </div>
      {sent ? (
        <div style={{ fontFamily: UI, fontSize: 13, fontWeight: 600, color: 'var(--apex-status-success)' }}>{sent} ✓</div>
      ) : (
        <>
          <textarea
            autoFocus
            className="apex-input"
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (isComposingKey(e)) return; if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } if (e.key === 'Escape') onClose(); }}
            placeholder="What should change? e.g. make this bigger"
            style={{ resize: 'none', fontFamily: UI, fontSize: 13.5, padding: '8px 10px' }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontFamily: UI, fontSize: 12.5, color: 'var(--apex-ink-600)' }}>
            <span>Send to</span>
            <select value={to} onChange={(e) => setTo(e.target.value)} className="apex-input" style={{ fontSize: 12.5, padding: '3px 6px' }}>
              {options.map((a) => <option key={a.id} value={a.id}>{a.name}{a.isGod ? ' (Legend)' : ''}</option>)}
            </select>
            <span style={{ color: 'var(--apex-ink-400)', fontSize: 11.5 }}>
              {to === target.agentId && target.reason === 'edited-file' ? 'it wrote this file' : to === target.agentId ? 'no Anchor has edited this file' : ''}
            </span>
            <span style={{ flex: 1 }} />
            <Btn primary onClick={send} disabled={!text.trim()}>Send</Btn>
          </div>
        </>
      )}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <div style={{ padding: 40, textAlign: 'center', fontFamily: UI, fontSize: 13, color: 'var(--apex-ink-500)', background: 'var(--apex-cream-100)', borderRadius: 'var(--apex-radius-xl)' }}>
      {children}
    </div>
  );
}
