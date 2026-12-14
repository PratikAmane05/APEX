import { useEffect, useRef, useState } from 'react';

export interface SidebarSplitterProps {
  width: number;
  onChange: (px: number) => void;
  viewportWidth: number;
  min?: number;
  max?: number;
}

/** Left (workspace) panel keeps at least this much room, so its stats bar,
 *  view tabs and Live flow never get crushed by a wide right panel. */
export const MIN_LEFT = 780;

/** Widest the right panel may be at this viewport width. */
export function sidebarMax(viewportWidth: number, min = 320, max = 1200): number {
  return Math.max(min, Math.min(max, viewportWidth * 0.5, viewportWidth - MIN_LEFT));
}

export function SidebarSplitter({
  width, onChange, viewportWidth, min = 320, max = 1200
}: SidebarSplitterProps) {
  const startRef = useRef<{ clientX: number; width: number } | null>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!startRef.current) return;
      const delta = startRef.current.clientX - e.clientX;
      const clampMax = sidebarMax(viewportWidth, min, max);
      const next = Math.min(clampMax, Math.max(min, startRef.current.width + delta));
      onChange(next);
    };
    const onUp = () => {
      startRef.current = null;
      setActive(false);
      document.body.style.cursor = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    if (active) {
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      document.body.style.cursor = 'ew-resize';
    }
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [active, viewportWidth, min, max, onChange]);

  return (
    <div
      onMouseDown={(e) => {
        startRef.current = { clientX: e.clientX, width };
        setActive(true);
        e.preventDefault();
      }}
      onDoubleClick={() => onChange(420)}
      title="Drag to resize · double-click to reset"
      style={{
        width: 8,
        cursor: 'ew-resize',
        flexShrink: 0,
        position: 'relative',
        background: 'transparent',
        transition: 'background 120ms ease'
      }}
    >
      {/* Hairline divider */}
      <div style={{
        position: 'absolute',
        top: 0, bottom: 0, left: 3,
        width: 1,
        background: active ? 'var(--apex-lemon)' : 'var(--apex-cream-300)',
        transition: 'background 120ms ease'
      }} />
      {/* Drag dots */}
      <div style={{
        position: 'absolute',
        top: '50%', left: 1, transform: 'translateY(-50%)',
        width: 6,
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3
      }}>
        {[0,1,2].map(i => (
          <span key={i} style={{
            width: 3, height: 3, borderRadius: '50%',
            background: active ? 'var(--apex-lemon)' : 'var(--apex-ink-300)',
            transition: 'background 120ms ease'
          }} />
        ))}
      </div>
    </div>
  );
}
