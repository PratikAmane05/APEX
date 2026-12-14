// Design tokens — single source of truth. Mirrors tokens.css for non-styled consumers (Pixi).
// Any change here must also update tokens.css.

export const colors = {
  cream: {
    50:  0xfafafa,  // app ground (zinc-50)
    100: 0xffffff,  // panels, cards
    200: 0xf4f4f5,  // inset surfaces (zinc-100)
    300: 0xe4e4e7   // hover, dividers (zinc-200)
  },
  paper: {
    100: 0xffffff,  // terminals, editors
    200: 0xfafafa
  },
  ink: {
    900: 0x09090b,  // primary text (zinc-950)
    700: 0x3f3f46,  // secondary text (zinc-700)
    500: 0x71717a,  // tertiary (zinc-500)
    300: 0xd4d4d8,  // borders (zinc-300)
    100: 0xf4f4f5   // faint dividers (zinc-100)
  },
  accent: {
    coral:      0xef4444,  coralLight: 0xfee2e2,
    mint:       0x10b981,  mintLight:  0xd1fae5,
    sky:        0x3b82f6,  skyLight:   0xdbeafe,
    lemon:      0x6366f1,  lemonLight: 0xe0e7ff,  // brand primary = indigo
    lilac:      0xa855f7,  lilacLight: 0xf3e8ff,
    peach:      0xf59e0b,  peachLight: 0xfef3c7
  },
  status: {
    idle:       0xa1a1aa,
    thinking:   0x3b82f6,
    working:    0x6366f1,
    blocked:    0xef4444,
    success:    0x10b981,
    ghost:      0xe4e4e7
  },
  world: {
    // Floor tiles — soft neutral palette for the redesigned canvas
    grassLight: 0xf0fdf4,
    grassDark:  0xdcfce7,
    woodLight:  0xfef9f0,
    woodDark:   0xfef3c7,
    path:       0xf8fafc,
    wall:       0xe2e8f0
  }
} as const;

export const space = {
  0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32, 7: 48, 8: 64
} as const;

export const radius = {
  sm: 4, md: 6, lg: 8, xl: 12
} as const;

// Mirrors tokens.css — update both together (test/bundled-fonts.test.cjs enforces it).
export const type = {
  display: '"Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Geeza Pro", "Noto Naskh Arabic", sans-serif',
  ui: '"Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Geeza Pro", "Noto Naskh Arabic", sans-serif',
  mono: '"Geist Mono", ui-monospace, "SF Mono", Menlo, "PingFang SC", "Microsoft YaHei", "Noto Sans Mono CJK SC", "Geeza Pro", "Noto Naskh Arabic", monospace'
} as const;

export const tileSize = 32; // px — the world is built from 32×32 tiles

export type AccentColorName =
  | 'coral' | 'mint' | 'sky' | 'lemon' | 'lilac' | 'peach';

export const accentByName: Record<AccentColorName, number> = {
  coral: colors.accent.coral,
  mint:  colors.accent.mint,
  sky:   colors.accent.sky,
  lemon: colors.accent.lemon,
  lilac: colors.accent.lilac,
  peach: colors.accent.peach
};

export const accentLightByName: Record<AccentColorName, number> = {
  coral: colors.accent.coralLight,
  mint:  colors.accent.mintLight,
  sky:   colors.accent.skyLight,
  lemon: colors.accent.lemonLight,
  lilac: colors.accent.lilacLight,
  peach: colors.accent.peachLight
};

// Convert 0xRRGGBB to "#RRGGBB"
export function hex(c: number): string {
  return '#' + c.toString(16).padStart(6, '0').toUpperCase();
}
