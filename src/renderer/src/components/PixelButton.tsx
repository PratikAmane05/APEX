import { CSSProperties, ReactNode, useState } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'destructive';
type Size = 'sm' | 'md' | 'lg';

export interface PixelButtonProps {
  variant?: Variant;
  size?: Size;
  children?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: CSSProperties;
  title?: string;
}

const heightBySize: Record<Size, number> = { sm: 26, md: 32, lg: 40 };
const padBySize: Record<Size, string>   = { sm: '0 10px', md: '0 14px', lg: '0 18px' };
const fsBySize: Record<Size, string>    = { sm: '12px', md: '13px', lg: '14px' };

export function PixelButton({
  variant = 'primary',
  size = 'md',
  children,
  onClick,
  disabled = false,
  fullWidth = false,
  style,
  title
}: PixelButtonProps) {
  const [hover, setHover] = useState(false);
  const [pressed, setPressed] = useState(false);

  const disabledText = 'var(--apex-ink-500)';

  const palette = (() => {
    switch (variant) {
      case 'primary':
        return {
          fill:   disabled ? 'var(--apex-cream-300)' : hover ? 'var(--apex-ink-700)' : 'var(--apex-ink-900)',
          text:   disabled ? disabledText : '#FFFFFF',
          border: 'transparent',
          ring:   'none'
        };
      case 'secondary':
        return {
          fill:   disabled ? 'var(--apex-cream-200)' : hover ? 'var(--apex-cream-200)' : 'var(--apex-cream-100)',
          text:   disabled ? disabledText : 'var(--apex-ink-900)',
          border: 'var(--apex-ink-300)',
          ring:   `inset 0 0 0 1px var(--apex-ink-300)`
        };
      case 'ghost':
        return {
          fill:   hover ? 'var(--apex-cream-200)' : 'transparent',
          text:   disabled ? disabledText : 'var(--apex-ink-700)',
          border: 'transparent',
          ring:   'none'
        };
      case 'destructive':
        return {
          fill:   disabled ? 'var(--apex-cream-200)' : hover ? '#DC2626' : 'var(--apex-coral)',
          text:   disabled ? disabledText : '#FFFFFF',
          border: 'transparent',
          ring:   'none'
        };
    }
  })();

  return (
    <button
      title={title}
      onClick={disabled ? undefined : onClick}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      onMouseLeave={() => { setPressed(false); setHover(false); }}
      onMouseEnter={() => setHover(true)}
      disabled={disabled}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        lineHeight: 1,
        flexShrink: 0,
        height: heightBySize[size],
        padding: padBySize[size],
        background: palette.fill,
        color: palette.text,
        border: 'none',
        borderRadius: 'var(--apex-radius-md)',
        boxShadow: palette.ring,
        transform: pressed && !disabled ? 'scale(0.98)' : 'none',
        transition: 'background 120ms ease, box-shadow 120ms ease, transform 80ms ease',
        fontFamily: 'var(--apex-font-ui)',
        fontWeight: 500,
        fontSize: fsBySize[size],
        cursor: disabled ? 'not-allowed' : 'pointer',
        width: fullWidth ? '100%' : 'auto',
        userSelect: 'none',
        whiteSpace: 'nowrap',
        opacity: disabled ? 0.6 : 1,
        ...style
      }}
    >
      {children}
    </button>
  );
}
