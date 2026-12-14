/**
 * The APEX crew — mascots from the APEX UI/UX style guide (§03 "Mascot: the Crew").
 *
 *   Pico  = the Legend: a friendly blue peak with a snow-cap crown and a
 *           spark-gold flag.
 *   Pins  = the Anchors: small sturdy climbing pins in a ROLE colour, with the
 *           role's glyph on the belly.
 *
 * Expression = agent state (idle, thinking, working, needs-you, done, error),
 * backed by a status badge so the state reads at 24px by colour AND shape.
 *
 * Ported 1:1 from the guide's generator functions (apex-product/style-guide.html);
 * only the colour variables are renamed to the app's --apex-* tokens.
 * Output is a static SVG string built from our own constants, never user input.
 */
import type { AgentCharacterName } from '@/scene/office/cast';
import type { StatusKind } from '@/components/PixelBadge';

export type MascotState = 'idle' | 'thinking' | 'working' | 'blocked' | 'done' | 'error';
export type MascotRole = 'designer' | 'builder' | 'tester' | 'researcher' | 'writer' | 'custom';

const INK = '#0E1B47';

interface FaceOpts { lx: number; rx: number; ey: number; my: number; erx?: number; ery?: number; s?: number }

function face(st: MascotState, o: FaceOpts): string {
  const { lx, rx, ey, my, erx = 4.5, ery = 6, s = 1 } = o;
  const cx = (lx + rx) / 2, mw = (rx - lx) / 3.2, sw = 2.6 * s;
  const eye = (x: number, y: number, a = erx, b = ery) =>
    `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="${INK}"/><circle cx="${x + a * .3}" cy="${y - b * .35}" r="${1.4 * s}" fill="#fff"/>`;
  const st_ = `stroke="${INK}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" fill="none"`;
  const cheeks = `<circle cx="${lx - erx * 1.8}" cy="${my - 1 * s}" r="${3.6 * s}" fill="#FF8FA3" opacity=".45"/><circle cx="${rx + erx * 1.8}" cy="${my - 1 * s}" r="${3.6 * s}" fill="#FF8FA3" opacity=".45"/>`;
  switch (st) {
    case 'thinking':
      return eye(lx + 2 * s, ey - 2.5 * s) + eye(rx + 2 * s, ey - 2.5 * s) + `<path d="M${cx - mw * .7} ${my + s}h${mw * 1.4}" ${st_}/>`;
    case 'working':
      return `<path d="M${lx - erx} ${ey - ery - 2.5 * s}l${erx * 2} ${2 * s}M${rx + erx} ${ey - ery - 2.5 * s}l${-erx * 2} ${2 * s}" ${st_}/>` +
        eye(lx, ey + s, erx, ery * .85) + eye(rx, ey + s, erx, ery * .85) +
        `<path d="M${cx - mw} ${my} Q${cx} ${my + mw * .7} ${cx + mw} ${my - s}" ${st_}/>`;
    case 'blocked':
      return `<path d="M${lx - erx} ${ey - ery - 3 * s}q${erx} ${-2 * s} ${erx * 2} ${-.5 * s}" ${st_}/>` +
        eye(lx, ey, erx * 1.1, ery * 1.15) + eye(rx, ey, erx * 1.1, ery * 1.15) +
        `<ellipse cx="${cx}" cy="${my + 1.5 * s}" rx="${mw * .38}" ry="${mw * .5}" fill="${INK}"/>`;
    case 'done':
      return `<path d="M${lx - erx} ${ey + 1.5 * s}q${erx} ${-erx * 2} ${erx * 2} 0M${rx - erx} ${ey + 1.5 * s}q${erx} ${-erx * 2} ${erx * 2} 0" ${st_}/>` +
        `<path d="M${cx - mw} ${my - s} Q${cx} ${my + mw * 1.5} ${cx + mw} ${my - s}Z" fill="${INK}" stroke="${INK}" stroke-width="${1.6 * s}" stroke-linejoin="round"/>` + cheeks;
    case 'error': {
      const k = erx * .8;
      return `<path d="M${lx - k} ${ey - k}l${k * 2} ${k * 2}M${lx + k} ${ey - k}l${-k * 2} ${k * 2}M${rx - k} ${ey - k}l${k * 2} ${k * 2}M${rx + k} ${ey - k}l${-k * 2} ${k * 2}" ${st_}/>` +
        `<path d="M${cx - mw} ${my + 2 * s}q${mw / 2} ${-3 * s} ${mw} 0t${mw} 0" ${st_}/>`;
    }
    default:
      return eye(lx, ey) + eye(rx, ey) + `<path d="M${cx - mw} ${my} Q${cx} ${my + mw * .95} ${cx + mw} ${my}" ${st_}/>` + cheeks;
  }
}

function badge(st: MascotState, x: number, y: number, r: number): string {
  if (st === 'idle') return '';
  const fills: Record<Exclude<MascotState, 'idle'>, string> = {
    thinking: '--apex-lemon', working: '--apex-lemon', blocked: '--apex-peach', done: '--apex-mint', error: '--apex-coral',
  };
  const g: Record<Exclude<MascotState, 'idle'>, string> = {
    thinking: '<circle cx="-5" cy="0" r="1.7"/><circle cx="0" cy="0" r="1.7"/><circle cx="5" cy="0" r="1.7"/>',
    working: '<path d="M0 -5.5 1.5 -1.5 5.5 0 1.5 1.5 0 5.5-1.5 1.5-5.5 0-1.5-1.5Z"/>',
    blocked: '<text x="0" y="4.2" text-anchor="middle" font-family="Geist,Arial,sans-serif" font-size="12" font-weight="700">?</text>',
    done: '<path d="M-4 0.2 -1 3.2 4 -3" fill="none" stroke="var(--apex-role-fg)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    error: '<path d="M0 -5V1" fill="none" stroke="var(--apex-role-fg)" stroke-width="2.4" stroke-linecap="round"/><circle cx="0" cy="4.3" r="1.4"/>',
  };
  return `<g transform="translate(${x} ${y}) scale(${r / 10})"><circle r="10" style="fill:var(${fills[st]})"/><g style="fill:var(--apex-role-fg)">${g[st]}</g></g>`;
}

/** Pico, the Legend. viewBox 120×120. */
export function picoSvg(st: MascotState = 'idle', size = 120): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 120 120" role="img" aria-label="Pico, the Legend, ${st}">
<ellipse cx="60" cy="112" rx="34" ry="4.5" fill="#0F1829" opacity=".14"/>
<path d="M60 16V3" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/><path d="M60.5 3 76 7.5 60.5 12Z" style="fill:var(--apex-spark)"/>
<ellipse cx="42" cy="108" rx="10" ry="4.5" style="fill:#7AA2FF;filter:brightness(.82)"/><ellipse cx="78" cy="108" rx="10" ry="4.5" style="fill:#7AA2FF;filter:brightness(.82)"/>
<path d="M60 15C64 15 67 18 70 23L104 88C109 98 104 107 94 107H26C16 107 11 98 16 88L50 23C53 18 56 15 60 15Z" style="fill:#7AA2FF"/>
<path d="M60 15C56 15 53 18 50 23L16 88C11 98 16 107 26 107H60Z" fill="#fff" opacity=".14"/>
<path d="M60 15C56 15 53 18 50 23L38.7 44Q44 51 49 44Q54.5 52 60 45Q65.5 52 71 44Q76 51 81.3 44L70 23C67 18 64 15 60 15Z" style="fill:var(--apex-snow)"/>
${face(st, { lx: 47, rx: 73, ey: 72, my: 87, erx: 4.6, ery: 6, s: 1 })}
${badge(st, 101, 36, 12)}</svg>`;
}

/** Bright pin colours per role (the style guide's dark-theme palette), used in
 *  both themes: they read well on light and dark surfaces alike. */
export const ROLE_PIN: Record<MascotRole, string> = {
  designer: '#A892FF', builder: '#3DD6B8', tester: '#F5B544', researcher: '#5CC4F2', writer: '#FF8FB1', custom: '#9AA7BD',
};

const GLY: Record<MascotRole, string> = {
  designer: '<path d="M0 -4 3 1.2 0 4-3 1.2Z" style="fill:{C}"/>',
  builder: '<path d="M-3 3 1.5 -1.5" fill="none" style="stroke:{C}" stroke-width="1.8" stroke-linecap="round"/><circle cx="2.4" cy="-2.4" r="2" fill="none" style="stroke:{C}" stroke-width="1.6"/>',
  tester: '<path d="M-3 0 -1 2.4 3.2 -2.4" fill="none" style="stroke:{C}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  researcher: '<circle cx="-.8" cy="-.8" r="2.4" fill="none" style="stroke:{C}" stroke-width="1.6"/><path d="m1 1 2.8 2.8" style="stroke:{C}" stroke-width="1.8" stroke-linecap="round"/>',
  writer: '<path d="M-3 -2H3M-3 0H3M-3 2H1" fill="none" style="stroke:{C}" stroke-width="1.5" stroke-linecap="round"/>',
  custom: '<path d="M0 -3V3M-3 0H3" fill="none" style="stroke:var(--apex-ink-500)" stroke-width="1.8" stroke-linecap="round"/>',
};

/** A Pin, an Anchor. viewBox 80×80. */
export function pinSvg(role: MascotRole = 'builder', st: MascotState = 'idle', size = 80, color?: string): string {
  const col = color ?? ROLE_PIN[role];
  return `<svg width="${size}" height="${size}" viewBox="0 0 80 80" role="img" aria-label="${role} Anchor, ${st}">
<ellipse cx="40" cy="75.5" rx="21" ry="3" fill="#0F1829" opacity=".14"/>
<circle cx="40" cy="15" r="8.5" fill="none" stroke="#AEBBD1" stroke-width="4"/>
<rect x="13" y="20" width="54" height="52" rx="21" style="fill:${col}"/>
<ellipse cx="29" cy="30" rx="9" ry="4.6" fill="#fff" opacity=".2"/>
${face(st, { lx: 30, rx: 50, ey: 42, my: 52, erx: 3.4, ery: 4.6, s: .78 })}
<circle cx="40" cy="63" r="5.4" fill="#fff" opacity=".96"/><g transform="translate(40 63) scale(.82)">${(GLY[role] ?? '').replaceAll('{C}', col)}</g>
${badge(st, 67, 17, 8.5)}</svg>`;
}

// ─── mapping from the app's agent model ──────────────────────────────────────

const ROLE_WORDS: [MascotRole, RegExp][] = [
  ['tester', /\b(test|tests|tester|qa|verify|verifier|review|reviewer|e2e|lint)\b/i],
  ['designer', /\b(ui|ux|design|designer|css|style|styling|frontend|front-end|layout|visual)\b/i],
  ['researcher', /\b(research|researcher|data|analy[sz]\w*|ml|investigat\w*|explore|spike)\b/i],
  ['writer', /\b(doc|docs|documentation|readme|writer|write-?up|copy|content|blog)\b/i],
];

/** Role for an agent (the belly glyph): from its name (e.g. "ui", "tests"),
 *  else builder. The picked character only sets the pin's colour.
 *  Only the first line of the hint counts: descriptions are often whole task
 *  contracts that mention every role, which would give unrelated agents one colour. */
export function mascotRole(character: AgentCharacterName, hint?: string): MascotRole {
  const name = hint?.split('\n')[0] ?? '';
  for (const [role, re] of ROLE_WORDS) if (re.test(name)) return role;
  void character;
  return 'builder';
}

export function mascotState(status?: StatusKind): MascotState {
  switch (status) {
    case 'working': case 'typing': case 'looping': case 'compacting': return 'working';
    case 'thinking': return 'thinking';
    case 'blocked': case 'waiting': return 'blocked';
    case 'success': return 'done';
    default: return 'idle';
  }
}
