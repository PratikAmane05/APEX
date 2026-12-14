import { CSSProperties, ReactNode } from 'react';
import { AccentColorName } from '@/design/tokens';

type Variant = 'default' | 'inset' | 'active' | 'terminal' | 'dialog';

export interface PixelPanelProps {
  variant?: Variant;
  title?: string;
  accent?: AccentColorName;
  children?: ReactNode;
  style?: CSSProperties;
  className?: string;
  noPadding?: boolean;
}

const borderByVariant: Record<Variant, string> = {
  default:  'inset 0 0 0 1px var(--apex-cream-300)',
  inset:    'inset 0 0 0 1px var(--apex-ink-100)',
  active:   'inset 0 0 0 1px var(--apex-cream-300)',
  terminal: 'inset 0 0 0 1px var(--apex-cream-300)',
  dialog:   'inset 0 0 0 1px var(--apex-ink-300)'
};

const fillByVariant: Record<Variant, string> = {
  default:  'var(--apex-cream-100)',
  inset:    'var(--apex-cream-200)',
  active:   'var(--apex-cream-100)',
  terminal: 'var(--apex-paper-100)',
  dialog:   'var(--apex-cream-50)'
};

const shadowByVariant: Record<Variant, string> = {
  default:  'var(--apex-shadow-sm)',
  inset:    'none',
  active:   'var(--apex-shadow-sm)',
  terminal: 'none',
  dialog:   'var(--apex-shadow-xl)'
};

const radiusByVariant: Record<Variant, string> = {
  default:  'var(--apex-radius-lg)',
  inset:    'var(--apex-radius-md)',
  active:   'var(--apex-radius-lg)',
  terminal: 'var(--apex-radius-lg)',
  dialog:   'var(--apex-radius-xl)'
};

export function PixelPanel({
  variant = 'default',
  title,
  accent,
  children,
  style,
  className,
  noPadding = false
}: PixelPanelProps) {
  const border = borderByVariant[variant];
  const dropShadow = shadowByVariant[variant];

  const baseStyle: CSSProperties = {
    background: fillByVariant[variant],
    boxShadow: dropShadow !== 'none'
      ? `${border}, ${dropShadow}`
      : border,
    borderRadius: radiusByVariant[variant],
    padding: noPadding ? 0 : 'var(--apex-space-3)',
    position: 'relative',
    overflow: 'hidden',
    ...style
  };

  // Active variant: paint a 2px accent ring
  if (variant === 'active' && accent) {
    baseStyle.boxShadow = `inset 0 0 0 2px var(--apex-${accent}), ${dropShadow}`;
  }

  return (
    <div className={className} style={baseStyle}>
      {title && (
        <div
          style={{
            margin: noPadding ? 0 : '-12px -12px 12px',
            padding: '8px 12px',
            background: accent ? `var(--apex-${accent}-light)` : 'var(--apex-cream-200)',
            color: accent ? `var(--apex-${accent})` : 'var(--apex-ink-700)',
            fontFamily: 'var(--apex-font-ui)',
            fontWeight: 600,
            fontSize: 'var(--apex-text-body-sm)',
            lineHeight: 'var(--apex-lh-body-sm)',
            borderBottom: '1px solid var(--apex-cream-300)'
          }}
        >
          {title}
        </div>
      )}
      {children}
    </div>
  );
}
