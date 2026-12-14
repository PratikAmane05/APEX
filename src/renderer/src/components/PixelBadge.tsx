import { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

export type StatusKind =
  | 'idle' | 'thinking' | 'working' | 'waiting' | 'blocked' | 'success' | 'ghost'
  | 'compacting' | 'looping'
  | 'typing';

export interface PixelBadgeProps {
  status: StatusKind;
  label?: string;
  style?: CSSProperties;
}

const colorByStatus: Record<StatusKind, string> = {
  idle:       'var(--apex-status-idle)',
  thinking:   'var(--apex-status-thinking)',
  working:    'var(--apex-status-working)',
  waiting:    'var(--apex-status-waiting)',
  blocked:    'var(--apex-status-blocked)',
  success:    'var(--apex-status-success)',
  ghost:      'var(--apex-status-ghost)',
  compacting: 'var(--apex-status-compacting)',
  looping:    'var(--apex-status-looping)',
  typing:     'var(--apex-status-typing)'
};

const bgByStatus: Record<StatusKind, string> = {
  idle:       'var(--apex-cream-200)',
  thinking:   'var(--apex-sky-light)',
  working:    'var(--apex-lemon-light)',
  waiting:    'var(--apex-peach-light)',
  blocked:    'var(--apex-coral-light)',
  success:    'var(--apex-mint-light)',
  ghost:      'var(--apex-cream-200)',
  compacting: 'var(--apex-lilac-light)',
  looping:    'var(--apex-peach-light)',
  typing:     'var(--apex-sky-light)'
};

const labelKeyByStatus: Record<StatusKind, string> = {
  idle:       'badge.idle',
  thinking:   'badge.thinking',
  working:    'badge.working',
  waiting:    'badge.waiting',
  blocked:    'badge.blocked',
  success:    'badge.success',
  ghost:      'badge.ghost',
  compacting: 'badge.compacting',
  looping:    'badge.looping',
  typing:     'badge.typing'
};

export function PixelBadge({ status, label, style }: PixelBadgeProps) {
  const { t } = useTranslation();
  const key = labelKeyByStatus[status];
  const text = label ?? (key ? t(key) : status);
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        flexShrink: 0,
        gap: 5,
        padding: '2px 8px',
        background: bgByStatus[status],
        borderRadius: 'var(--apex-radius-full)',
        fontFamily: 'var(--apex-font-ui)',
        fontWeight: 500,
        fontSize: 11,
        lineHeight: '16px',
        color: colorByStatus[status],
        userSelect: 'none',
        ...style
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          background: colorByStatus[status],
          borderRadius: '50%',
          flexShrink: 0
        }}
      />
      {text}
    </span>
  );
}
