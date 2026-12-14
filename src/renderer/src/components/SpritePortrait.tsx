import { memo } from 'react';
import { pinColor, type AgentCharacterName } from '@/scene/office/cast';
import type { StatusKind } from '@/components/PixelBadge';
import { picoSvg, pinSvg, mascotRole, mascotState, type MascotState } from '@/components/mascot';

/** Base mascot box at scale 1 — the style guide's 24px avatar size. */
export const MASCOT_BASE = 24;

/** Soft lift under every mascot — replaces the old tinted tile behind it. */
export const MASCOT_SHADOW = 'drop-shadow(0 1px 1.5px rgba(15,24,41,.22)) drop-shadow(0 3px 6px rgba(15,24,41,.14))';

export interface SpritePortraitProps {
  character: AgentCharacterName;
  /** Size multiplier: rendered at MASCOT_BASE × scale px square. */
  scale?: number;
  background?: string;
  /** Live agent status — drives the mascot's expression + badge. */
  status?: StatusKind;
  /** Explicit mascot state (overrides `status`), e.g. a history 'done'/'error'. */
  state?: MascotState;
  /** Name/description text used to pick the Pin's role colour. */
  roleHint?: string;
  /** Drop the default lift shadow (e.g. tiny inline uses). */
  flat?: boolean;
}

/**
 * An agent's APEX mascot: Pico for the Legend, a role-coloured Pin for an Anchor
 * (see components/mascot.ts). Name kept for the many existing call sites.
 */
export const SpritePortrait = memo(function SpritePortrait({
  character,
  scale = 2,
  background = 'transparent',
  status,
  state,
  roleHint,
  flat = false,
}: SpritePortraitProps) {
  const size = Math.round(MASCOT_BASE * scale);
  const st = state ?? mascotState(status);
  const svg = character === 'legend'
    ? picoSvg(st, size)
    : pinSvg(mascotRole(character, roleHint), st, size, pinColor(character));
  return (
    <span
      style={{ display: 'inline-block', width: size, height: size, lineHeight: 0, background, flexShrink: 0, filter: flat ? undefined : MASCOT_SHADOW }}
      // Static SVG generated from our own constants (mascot.ts) — no user input.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
});
