import { useTypewriter } from '@/hooks/useTypewriter';
import type { AccentColorName } from '@/design/tokens';

export interface RecentTextProps {
  accent: AccentColorName;
  text: string;
  seed: number | undefined;
}

/**
 * Shows the agent's most recent assistant message with a streaming typewriter.
 * The cursor blink persists after the stream completes — same shape Claude Code
 * uses while it's still composing — and disappears only when text is empty.
 */
export function RecentText({ accent, text, seed }: RecentTextProps) {
  const { shown, done } = useTypewriter(text, seed);
  if (!text) return null;
  return (
    <div style={{
      background: 'var(--apex-cream-50)',
      boxShadow: `inset 0 0 0 1px var(--apex-ink-100), inset 4px 0 0 var(--apex-${accent})`,
      padding: '8px 10px 8px 16px',
      display: 'flex',
      flexDirection: 'column',
      gap: 4
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        fontFamily: 'var(--apex-font-display)',
        fontSize: 8, lineHeight: '12px',
        color: 'var(--apex-ink-700)',
        textTransform: 'uppercase'
      }}>
        <span>recent</span>
        <span style={{
          display: 'inline-flex', alignItems: 'center', gap: 4,
          color: done ? 'var(--apex-ink-500)' : `var(--apex-${accent})`
        }}>
          <span style={{
            width: 6, height: 6,
            background: done ? 'var(--apex-ink-500)' : `var(--apex-${accent})`,
            boxShadow: 'inset 0 0 0 1px var(--apex-ink-300)',
            animation: done ? 'none' : 'apex-pulse 800ms steps(2, end) infinite'
          }} />
          {done ? 'idle' : 'live'}
        </span>
      </div>
      <div style={{
        fontFamily: 'var(--apex-font-ui)',
        fontSize: 13,
        lineHeight: '18px',
        color: 'var(--apex-ink-900)',
        minHeight: 36
      }}>
        {shown}
        <span style={{
          display: 'inline-block',
          width: 7,
          height: 14,
          marginLeft: 2,
          verticalAlign: '-2px',
          background: 'var(--apex-ink-900)',
          animation: 'apex-blink 700ms steps(2, end) infinite',
          opacity: done ? 0 : 1
        }} />
      </div>
    </div>
  );
}
