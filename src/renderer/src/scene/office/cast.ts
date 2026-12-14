// Apex agent cast — roster metadata + sprite frames.
//
// Both the static portraits (cards / picker) and the in-scene walking sprites are
// fully custom-drawn from the same per-character recipes in portraitArt.ts:
// the scene sprite reuses the portrait's exact head/face/clothing and adds legs,
// so an agent on the floor looks identical to its card. See assets/ATTRIBUTION.md.

import { Texture } from 'pixi.js';
import { paintPortrait, sceneFrameBufs, SCENE_W, SCENE_H } from './portraitArt';

// Internal keys kept stable for backward compat with stored agent configs.
export type AgentCharacterName =
  | 'legend' | 'jim' | 'pam' | 'dwight' | 'kevin' | 'angela'
  | 'oscar' | 'stanley' | 'phyllis' | 'andy' | 'kelly' | 'ryan'
  | 'toby' | 'creed' | 'meredith';

/** @deprecated use AgentCharacterName */
export type OfficeCharacterName = AgentCharacterName;

export interface CastMember {
  name: AgentCharacterName;
  displayName: string;
  /** Signature accent color (hex) — used for the in-scene selection glow. */
  shirt: string;
  /** Blurb shown when this character is picked / has no description yet. */
  blurb: string;
  /** Pin body colour. Bright (the style guide's dark-theme palette) and the
   *  same in both themes, so an agent keeps one colour everywhere. */
  pin: string;
}

/** Selectable roster, in display order. */
export const AGENT_CAST: CastMember[] = [
  { name: 'legend',   displayName: 'Apex',   shirt: '#5a6b8c', pin: '#7AA2FF', blurb: 'Fleet orchestrator' },
  { name: 'jim',      displayName: 'Byte',   shirt: '#3DD6B8', pin: '#3DD6B8', blurb: 'Full-stack engineer' },
  { name: 'pam',      displayName: 'Pixel',  shirt: '#A892FF', pin: '#A892FF', blurb: 'Design & UX' },
  { name: 'dwight',   displayName: 'Kernel', shirt: '#FFA45C', pin: '#FFA45C', blurb: 'DevOps' },
  { name: 'kevin',    displayName: 'Vector', shirt: '#5CC4F2', pin: '#5CC4F2', blurb: 'Data engineer' },
  { name: 'angela',   displayName: 'Cache',  shirt: '#6EE7B7', pin: '#6EE7B7', blurb: 'Backend engineer' },
  { name: 'oscar',    displayName: 'Lambda', shirt: '#8FA8FF', pin: '#8FA8FF', blurb: 'Architect' },
  { name: 'stanley',  displayName: 'Sudo',   shirt: '#F5B544', pin: '#F5B544', blurb: 'Systems engineer' },
  { name: 'phyllis',  displayName: 'Echo',   shirt: '#FF8FB1', pin: '#FF8FB1', blurb: 'Product manager' },
  { name: 'andy',     displayName: 'Flux',   shirt: '#B4E05A', pin: '#B4E05A', blurb: 'Frontend engineer' },
  { name: 'kelly',    displayName: 'Nova',   shirt: '#FF8A7A', pin: '#FF8A7A', blurb: 'Growth' },
  { name: 'ryan',     displayName: 'Shell',  shirt: '#5CD6E6', pin: '#5CD6E6', blurb: 'Infrastructure' },
  { name: 'toby',     displayName: 'Patch',  shirt: '#FFD54F', pin: '#FFD54F', blurb: 'QA engineer' },
  { name: 'creed',    displayName: 'Cipher', shirt: '#E879F9', pin: '#E879F9', blurb: 'Security' },
  { name: 'meredith', displayName: 'Tensor', shirt: '#FF6FD8', pin: '#FF6FD8', blurb: 'ML engineer' },
];

/** What you can pick for a new or edited Anchor. The Legend's mascot is left
 *  out: there is one Legend per project, and it already has it. */
export const ANCHOR_CAST: CastMember[] = AGENT_CAST.filter((c) => c.name !== 'legend');

/** @deprecated use AGENT_CAST */
export const OFFICE_CAST = AGENT_CAST;

export const CAST_BY_NAME: Record<AgentCharacterName, CastMember> =
  Object.fromEntries(AGENT_CAST.map((c) => [c.name, c])) as Record<AgentCharacterName, CastMember>;

export const AGENT_BY_NAME = CAST_BY_NAME;

/** An agent's pin colour (bright, theme-independent). */
export function pinColor(character: AgentCharacterName | string | undefined): string {
  return CAST_BY_NAME[character as AgentCharacterName]?.pin ?? '#7AA2FF';
}

export { characterForId } from './castPick';

export const DEFAULT_CHARACTER: AgentCharacterName = 'jim';

export function hexToNumber(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

// ─── scene frames ────────────────────────────────────────────────────────────
const frameCache = new Map<AgentCharacterName, Texture[][]>();

function bufToTexture(buf: Uint8ClampedArray): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = SCENE_W; canvas.height = SCENE_H;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(SCENE_W, SCENE_H);
  img.data.set(buf);
  ctx.putImageData(img, 0, 0);
  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'nearest';
  return tex;
}

/**
 * Frame grid CharacterSprite expects: 3 rows (down, up, right) × 7 frames
 * [walk1, walk2, walk3, type1, type2, read1, read2].
 */
export async function getCastFrames(name: AgentCharacterName): Promise<Texture[][]> {
  const cached = frameCache.get(name);
  if (cached) return cached;
  const { front, back } = sceneFrameBufs(name);
  const toRow = (bufs: Uint8ClampedArray[]): Texture[] => {
    const [stand, stepL, stepR] = bufs.map(bufToTexture);
    return [stand, stepL, stepR, stand, stand, stand, stand];
  };
  const frontRow = toRow(front);
  const frames: Texture[][] = [frontRow, toRow(back), frontRow]; // down, up, right
  frameCache.set(name, frames);
  return frames;
}

/**
 * Paint a character's static portrait for cards / the picker.
 */
export async function paintCastPortrait(
  ctx: CanvasRenderingContext2D,
  name: AgentCharacterName,
  scale = 2,
): Promise<void> {
  paintPortrait(ctx, name, scale);
}
