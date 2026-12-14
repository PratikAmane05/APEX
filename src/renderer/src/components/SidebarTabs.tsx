import { useTranslation } from 'react-i18next';
import { type SidebarTab } from '@/store/store';
import { type AccentColorName } from '@/design/tokens';
import { Icon, type IconName } from './Icon';

const TABS: { key: SidebarTab; labelKey: string; icon: IconName }[] = [
  { key: 'chat',     labelKey: 'sidebar.chat',     icon: 'sparkle' },
  { key: 'terminal', labelKey: 'sidebar.terminal', icon: 'terminal' },
  { key: 'messages', labelKey: 'sidebar.messages', icon: 'bell' },
  { key: 'traces',   labelKey: 'sidebar.traces',   icon: 'web' }
];

export interface SidebarTabsProps {
  current: SidebarTab;
  accent: AccentColorName;
  onChange: (tab: SidebarTab) => void;
  /** Tabs to leave out (e.g. Messages while the agent has none). */
  hidden?: SidebarTab[];
  /** Small count shown next to a tab's label. */
  counts?: Partial<Record<SidebarTab, number>>;
}

export function SidebarTabs({ current, onChange, hidden, counts }: SidebarTabsProps) {
  const { t } = useTranslation();
  return (
    <div style={{
      display: 'flex',
      gap: 0,
      background: 'var(--apex-cream-100)',
      borderBottom: '1px solid var(--apex-cream-300)',
      flexShrink: 0
    }}>
      {TABS.filter(tab => !hidden?.includes(tab.key)).map(tab => {
        const active = current === tab.key;
        return (
          <button
            key={tab.key}
            onClick={() => onChange(tab.key)}
            style={{
              flex: 1,
              height: 34,
              padding: '0 8px',
              border: 'none',
              cursor: 'pointer',
              background: 'transparent',
              borderBottom: active ? '2px solid var(--apex-lemon)' : '2px solid transparent',
              marginBottom: -1,
              fontFamily: 'var(--apex-font-ui)',
              fontWeight: active ? 600 : 400,
              fontSize: 12,
              lineHeight: '20px',
              color: active ? 'var(--apex-lemon)' : 'var(--apex-ink-500)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
              transition: 'color 120ms ease, border-color 120ms ease'
            }}
          >
            <Icon name={tab.icon} /> {t(tab.labelKey)}
            {!!counts?.[tab.key] && (
              <span style={{
                minWidth: 16, height: 16, padding: '0 5px', borderRadius: 'var(--apex-radius-full)',
                background: 'var(--apex-lemon-light)', color: 'var(--apex-lemon)',
                fontSize: 10, fontWeight: 600, lineHeight: '16px', textAlign: 'center',
              }}>{counts[tab.key]}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
