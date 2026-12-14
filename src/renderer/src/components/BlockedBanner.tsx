import { useTranslation } from 'react-i18next';
import { PixelButton } from './PixelButton';
import { Icon } from './Icon';
import type { BlockReason } from '@/store/store';

export interface BlockedBannerProps {
  reason: BlockReason;
  onAction: (label: string, send?: string) => void;
}

export function BlockedBanner({ reason, onAction }: BlockedBannerProps) {
  const { t } = useTranslation();
  return (
    <div style={{
      background: 'var(--apex-coral-light)',
      border: '1px solid var(--apex-coral)',
      borderRadius: 'var(--apex-radius-lg)',
      padding: 12,
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
      boxShadow: 'var(--apex-shadow-sm)'
    }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 6,
        fontFamily: 'var(--apex-font-ui)',
        fontWeight: 600,
        fontSize: 12, lineHeight: '16px',
        color: 'var(--apex-coral)'
      }}>
        <Icon name="bell" /> {t('blockedBanner.needsYou')}
      </div>
      <div style={{
        fontFamily: 'var(--apex-font-ui)',
        fontWeight: 500,
        fontSize: 14,
        lineHeight: '20px',
        color: 'var(--apex-ink-900)'
      }}>
        {reason.summary}
      </div>
      <div style={{
        fontSize: 13,
        lineHeight: '18px',
        color: 'var(--apex-ink-700)'
      }}>
        {reason.detail}
      </div>
      {reason.command && (
        <div style={{
          fontFamily: 'var(--apex-font-mono)',
          fontSize: 12,
          lineHeight: '18px',
          color: 'var(--apex-ink-900)',
          background: 'var(--apex-paper-100)',
          padding: '4px 10px',
          borderRadius: 'var(--apex-radius-md)',
          border: '1px solid var(--apex-cream-300)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis'
        }}>
          $ {reason.command}
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {reason.actions.map((a) => (
          <PixelButton
            key={a.label}
            variant={a.kind === 'approve' ? 'primary' : a.kind === 'deny' ? 'destructive' : 'secondary'}
            size="sm"
            onClick={() => onAction(a.label, a.send)}
          >
            {a.label}
          </PixelButton>
        ))}
      </div>
    </div>
  );
}
