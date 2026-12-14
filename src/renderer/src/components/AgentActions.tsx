/**
 * The controls for one Anchor, in plain words.
 *
 * It used to be six buttons (block tools, stop after this step, 1:1, edit,
 * terminal, ✕) plus a separate "steer" box, and you had to hover each one to
 * learn what it did. Now:
 *   - Stop, only while the agent is working: finish this step, then stop.
 *   - A "⋯" menu where every action says what it does in one line.
 *   - Small chips under the name for the states those actions leave behind
 *     (talking 1:1, tools blocked, stopping).
 *
 * The behaviour behind each action is unchanged: the same IPC calls the old
 * AgentControlStrip / AgentHoldButton made.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useStore, type Agent } from '@/store/store';
import { isComposingKey } from '@shared/imeGuard';

interface Snapshot { paused: boolean; halted: boolean; pendingSteers: number }

const ACTIVE = new Set(['working', 'thinking', 'typing', 'compacting', 'looping']);

export function useAgentControl(agent: Agent) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  useEffect(() => {
    let alive = true;
    window.apex.controlSnapshot(agent.id).then((s) => { if (alive && s) setSnap(s); }).catch(() => { /* none */ });
    return () => { alive = false; };
  }, [agent.id]);
  return { snap, setSnap };
}

/** State chips shown under the agent's name. */
export function AgentStateChips({ agent, snap }: { agent: Agent; snap: Snapshot | null }) {
  const chips: { text: string; tone: string }[] = [];
  if (agent.onHold) chips.push({ text: 'talking 1:1', tone: 'var(--apex-lemon)' });
  if (snap?.paused) chips.push({ text: 'tools blocked', tone: 'var(--apex-peach)' });
  if (snap?.halted) chips.push({ text: 'stopping after this step', tone: 'var(--apex-coral)' });
  if (snap?.pendingSteers) chips.push({ text: `${snap.pendingSteers} note${snap.pendingSteers === 1 ? '' : 's'} waiting`, tone: 'var(--apex-ink-500)' });
  if (!chips.length) return null;
  return (
    <>
      {chips.map((c) => (
        <span key={c.text} style={{
          display: 'inline-flex', alignItems: 'center', gap: 4, padding: '0 7px', height: 18,
          borderRadius: 'var(--apex-radius-full)', fontSize: 11, fontWeight: 500, whiteSpace: 'nowrap',
          color: c.tone, background: `color-mix(in srgb, ${c.tone} 12%, transparent)`,
        }}>{c.text}</span>
      ))}
    </>
  );
}

function MenuItem({ title, hint, onClick, danger, disabled }: {
  title: string; hint: string; onClick: () => void; danger?: boolean; disabled?: boolean;
}) {
  return (
    <button
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="apex-menu-item"
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1, width: '100%',
        padding: '7px 10px', border: 'none', borderRadius: 'var(--apex-radius-md)', textAlign: 'left',
        background: 'transparent', cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.5 : 1,
      }}
    >
      <span style={{ fontSize: 13, fontWeight: 500, color: danger ? 'var(--apex-coral)' : 'var(--apex-ink-900)' }}>{title}</span>
      <span style={{ fontSize: 11.5, lineHeight: '15px', color: 'var(--apex-ink-500)' }}>{hint}</span>
    </button>
  );
}

const iconBtn = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, height: 28,
  padding: '0 10px', borderRadius: 'var(--apex-radius-md)', cursor: 'pointer',
  fontFamily: 'var(--apex-font-ui)', fontSize: 12.5, fontWeight: 500,
} as const;

export function AgentActions({ agent, snap, setSnap, onEdit, onRemove }: {
  agent: Agent;
  snap: Snapshot | null;
  setSnap: (s: Snapshot) => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const godName = useStore((s) => s.agents.find((a) => a.isGod)?.name) ?? 'Legend';
  const [open, setOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState('');
  const [flash, setFlash] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const working = ACTIVE.has(agent.status);
  const live = !!agent.ptyId;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc); };
  }, [open]);

  const say = (m: string) => { setFlash(m); window.setTimeout(() => setFlash(''), 2200); };
  const run = (fn: () => Promise<unknown> | void) => { setOpen(false); void fn(); };

  const stop = async () => { const s = await window.apex.controlHalt(agent.id); if (s) setSnap(s); say('Will stop after the current step'); };
  const toggleTools = async () => {
    const s = snap?.paused ? await window.apex.controlResume(agent.id) : await window.apex.controlPause(agent.id, true);
    if (s) setSnap(s);
    say(snap?.paused ? 'Tools allowed again' : 'Tools blocked');
  };
  const toggleHold = async () => {
    const on = !agent.onHold;
    const r = await window.apex.hiveSetAgentHold?.(agent.id, on);
    if (r?.ok) { useStore.getState().updateAgent(agent.id, { onHold: on }); say(on ? `${godName} won't send it work` : `${godName} can send it work again`); }
    else say(r?.error ?? 'Could not change that');
  };
  const openTerminal = async () => {
    const r = await window.apex.openTerminalAt(agent.cwd);
    say(r.ok ? 'Opened Terminal' : (r.error ?? 'Could not open Terminal'));
  };
  const sendNote = async () => {
    const text = note.trim();
    if (!text) return;
    const s = await window.apex.controlSteer(agent.id, text);
    if (s) setSnap(s);
    setNote(''); setNoteOpen(false); say('Note added to its next step');
  };

  let menu: ReactNode = null;
  if (open) {
    menu = (
      <div role="menu" style={{
        position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 50, width: 280, padding: 4,
        background: 'var(--apex-cream-100)', borderRadius: 'var(--apex-radius-lg)',
        boxShadow: 'var(--apex-shadow-lg, 0 8px 28px rgba(15,23,42,.16)), 0 0 0 1px var(--apex-cream-300)',
      }}>
        <MenuItem title="Edit agent" hint="Name, look, model and its briefing." onClick={() => run(onEdit)} />
        {live && <MenuItem title="Add a note to its current step" hint="It reads the note before its next move. Nothing is typed into the terminal." onClick={() => run(() => setNoteOpen(true))} />}
        {live && (
          <MenuItem
            title={agent.onHold ? 'End 1:1' : 'Talk 1:1'}
            hint={agent.onHold ? `${godName} can give it work again.` : `${godName} stops giving it work while you talk to it.`}
            onClick={() => run(toggleHold)}
          />
        )}
        {live && (
          <MenuItem
            title={snap?.paused ? 'Allow tools' : 'Block tools'}
            hint={snap?.paused ? 'It can read, edit and run things again.' : 'It can still think and reply, but can’t touch files or run commands.'}
            onClick={() => run(toggleTools)}
          />
        )}
        <MenuItem title="Open in Terminal" hint={`A Terminal window in ${agent.cwd}`} onClick={() => run(openTerminal)} />
        {live && (
          <>
            <div style={{ height: 1, background: 'var(--apex-cream-300)', margin: '4px 6px' }} />
            <MenuItem danger title="Remove agent" hint="Ends its session and closes its terminal." onClick={() => run(onRemove)} />
          </>
        )}
      </div>
    );
  }

  return (
    <div ref={root} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6 }}>
      {flash && <span style={{ fontSize: 11.5, color: 'var(--apex-ink-500)', whiteSpace: 'nowrap' }}>{flash}</span>}
      {live && working && !snap?.halted && (
        <button
          onClick={() => void stop()}
          className="apex-tip apex-tip-wrap"
          data-tip="Let it finish the step it is on, then stop. You can message it to carry on."
          style={{ ...iconBtn, border: '1px solid var(--apex-cream-300)', background: 'var(--apex-cream-100)', color: 'var(--apex-ink-900)' }}
        >
          <svg width="10" height="10" viewBox="0 0 10 10"><rect width="10" height="10" rx="2" fill="var(--apex-coral)" /></svg>
          Stop
        </button>
      )}
      <button
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{
          ...iconBtn, width: 30, padding: 0, border: '1px solid var(--apex-cream-300)',
          background: open ? 'var(--apex-cream-200)' : 'var(--apex-cream-100)', color: 'var(--apex-ink-700)',
        }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></svg>
      </button>
      {menu}
      {noteOpen && (
        <div style={{
          position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 50, width: 300, padding: 8,
          display: 'flex', gap: 6, background: 'var(--apex-cream-100)', borderRadius: 'var(--apex-radius-lg)',
          boxShadow: 'var(--apex-shadow-lg, 0 8px 28px rgba(15,23,42,.16)), 0 0 0 1px var(--apex-cream-300)',
        }}>
          <input
            autoFocus
            className="apex-input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => { if (isComposingKey(e)) return; if (e.key === 'Enter') void sendNote(); if (e.key === 'Escape') setNoteOpen(false); }}
            placeholder="e.g. use the existing Button component"
            style={{ flex: 1, minWidth: 0, fontSize: 12.5, padding: '5px 8px' }}
          />
          <button onClick={() => void sendNote()} disabled={!note.trim()} style={{
            ...iconBtn, border: 'none', background: 'var(--apex-lemon)', color: 'var(--apex-on-accent)', opacity: note.trim() ? 1 : 0.5,
          }}>Add</button>
        </div>
      )}
    </div>
  );
}
