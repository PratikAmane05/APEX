/**
 * Point-and-edit for the Preview: you click an element in the running app,
 * type what to change, and the request goes to the Anchor that wrote that
 * part, with the file and the element attached.
 *
 *   pickInPreview  runs a small picker inside the preview iframe (it is
 *                  cross-origin, so it has to go through the main process's
 *                  frame handle) and resolves with what was clicked;
 *   locateSource   finds the source file that most likely renders it, by
 *                  its text, then its id, then its class names;
 *   ownerOf        finds the Anchor whose session wrote or edited that file.
 */
import { openSync, readSync, fstatSync, closeSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, extname, resolve } from 'node:path';
import type { WebContents, WebFrameMain } from 'electron';
import { resolveSession } from './sessionLocate';

export interface PickedElement {
  tag: string;
  text: string;
  id: string;
  classes: string[];
  selector: string;
  html: string;
}
export interface PickTarget {
  pick: PickedElement;
  file?: string;   // relative to the project
  line?: number;
  agentId: string; // who gets the request
  agentName: string;
  /** Why that agent: it edited the file, or it is the Legend (fallback). */
  reason: 'edited-file' | 'legend';
}

// Runs inside the previewed page. Highlights what's under the cursor; a click
// picks it, Escape cancels. Cleans up after itself either way.
const PICKER = `new Promise((resolve) => {
  const box = document.createElement('div');
  const tip = document.createElement('div');
  box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #f5b800;background:rgba(245,184,0,.12);border-radius:4px;transition:all 60ms ease-out;';
  tip.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;font:600 11px/1 system-ui;padding:4px 7px;border-radius:5px;background:#1c1917;color:#fff;white-space:nowrap;';
  document.documentElement.append(box, tip);
  const prevCursor = document.documentElement.style.cursor;
  document.documentElement.style.cursor = 'crosshair';
  let cur = null;
  const label = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '');
  const move = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el === box || el === tip) return;
    cur = el;
    const r = el.getBoundingClientRect();
    Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    tip.textContent = label(el);
    tip.style.left = Math.max(4, r.left) + 'px';
    tip.style.top = Math.max(4, r.top - 22) + 'px';
  };
  const selectorOf = (el) => {
    const parts = [];
    for (let n = el; n && n.nodeType === 1 && parts.length < 5; n = n.parentElement) {
      if (n.id) { parts.unshift('#' + n.id); break; }
      const sibs = n.parentElement ? [...n.parentElement.children].filter((c) => c.tagName === n.tagName) : [];
      parts.unshift(n.tagName.toLowerCase() + (sibs.length > 1 ? ':nth-of-type(' + (sibs.indexOf(n) + 1) + ')' : ''));
    }
    return parts.join(' > ');
  };
  const done = (value) => {
    removeEventListener('mousemove', move, true);
    removeEventListener('click', click, true);
    removeEventListener('mousedown', block, true);
    removeEventListener('keydown', key, true);
    box.remove(); tip.remove();
    document.documentElement.style.cursor = prevCursor;
    resolve(value);
  };
  const block = (e) => { e.preventDefault(); e.stopPropagation(); };
  const click = (e) => {
    e.preventDefault(); e.stopPropagation();
    const el = cur || document.elementFromPoint(e.clientX, e.clientY);
    if (!el) return done(null);
    done({
      tag: el.tagName.toLowerCase(),
      text: (el.innerText || el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 200),
      id: el.id || '',
      classes: typeof el.className === 'string' ? el.className.trim().split(/\\s+/).filter(Boolean).slice(0, 12) : [],
      selector: selectorOf(el),
      html: el.outerHTML.replace(/\\s+/g, ' ').slice(0, 600),
    });
  };
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
  addEventListener('mousemove', move, true);
  addEventListener('mousedown', block, true);
  addEventListener('click', click, true);
  addEventListener('keydown', key, true);
})`;

const CANCEL = `dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`;

function previewFrame(sender: WebContents, url: string): WebFrameMain | null {
  let origin: string;
  try { origin = new URL(url).origin; } catch { return null; }
  for (const f of sender.mainFrame.framesInSubtree) {
    if (f === sender.mainFrame) continue;
    try { if (new URL(f.url).origin === origin) return f; } catch { /* about:blank etc */ }
  }
  return null;
}

export async function pickInPreview(sender: WebContents, url: string): Promise<PickedElement | null> {
  const frame = previewFrame(sender, url);
  if (!frame) throw new Error('The preview isn’t showing yet.');
  return (await frame.executeJavaScript(PICKER, true)) as PickedElement | null;
}

export async function cancelPick(sender: WebContents, url: string): Promise<void> {
  const frame = previewFrame(sender, url);
  if (frame) await frame.executeJavaScript(CANCEL).catch(() => undefined);
}

// ─── where it comes from ─────────────────────────────────────────────────────

const SRC_EXT = new Set(['.tsx', '.jsx', '.ts', '.js', '.mjs', '.vue', '.svelte', '.astro', '.html', '.css', '.scss', '.mdx']);
const SKIP = new Set(['node_modules', '.git', 'hive', 'dist', 'build', 'out', '.next', '.vite', 'coverage', '.turbo', '.cache', '.claude', 'public']);

function sourceFiles(cwd: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    let entries: import('node:fs').Dirent[];
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (out.length > 3000) return;
      if (SKIP.has(e.name) || e.name.startsWith('.')) continue;
      const abs = join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else if (e.isFile() && SRC_EXT.has(extname(e.name))) {
        try { if (statSync(abs).size < 512 * 1024) out.push(abs); } catch { /* raced */ }
      }
    }
  };
  walk(cwd);
  return out;
}

/** Best guess at the file (and line) that renders the picked element. */
export function locateSource(cwd: string, pick: PickedElement): { file?: string; line?: number } {
  const files = sourceFiles(cwd).map((abs) => {
    try { return { abs, text: readFileSync(abs, 'utf8') }; } catch { return { abs, text: '' }; }
  });
  // Component files beat stylesheets and HTML shells.
  const rank = (abs: string) => (/\.(tsx|jsx|vue|svelte|astro)$/.test(abs) ? 0 : /\.(ts|js|mjs|mdx)$/.test(abs) ? 1 : /\.html$/.test(abs) ? 2 : 3);
  const needles: string[] = [];
  const words = pick.text.split(' ').slice(0, 8).join(' ');
  if (words.length >= 4) needles.push(words, pick.text.split(' ').slice(0, 3).join(' '));
  if (pick.id) needles.push(`id="${pick.id}"`, `id={'${pick.id}'}`, pick.id);
  // Distinctive classes first: long names, no Tailwind-style utilities.
  const classes = [...pick.classes].filter((c) => !/[:[\]/]/.test(c)).sort((a, b) => b.length - a.length);
  needles.push(...classes.slice(0, 4));
  for (const needle of needles) {
    if (needle.length < 3) continue;
    const hits = files.filter((f) => f.text.includes(needle)).sort((a, b) => rank(a.abs) - rank(b.abs));
    if (hits.length) {
      const hit = hits[0];
      const line = hit.text.slice(0, hit.text.indexOf(needle)).split('\n').length;
      return { file: relative(cwd, hit.abs), line };
    }
  }
  return {};
}

function tail(path: string, maxBytes: number): string {
  const fd = openSync(path, 'r');
  try {
    const size = fstatSync(fd).size;
    const start = Math.max(0, size - maxBytes);
    const buf = Buffer.alloc(size - start);
    readSync(fd, buf, 0, buf.length, start);
    return buf.toString('utf8');
  } finally { closeSync(fd); }
}

interface Rec { name?: string; cwd?: string; sessionId?: string; provider?: string; archived?: boolean }

/** Files a shell command writes: `> f`, `>> f`, `tee f`, following `cd`. */
export function filesWrittenByShell(command: string, startDir: string): string[] {
  const out: string[] = [];
  let dir = startDir;
  // Heredoc bodies aren't commands: keep only the line that opens each one.
  const lines: string[] = [];
  let until: string | null = null;
  for (const line of command.split('\n')) {
    if (until !== null) { if (line.trim() === until) until = null; continue; }
    lines.push(line);
    const h = /<<-?\s*['"]?(\w+)['"]?/.exec(line);
    if (h) until = h[1];
  }
  for (const seg of lines.join('\n').split(/&&|\|\||;|\n|\|/)) {
    const t = seg.trim();
    const cd = /^cd\s+['"]?([^'"\s]+)['"]?$/.exec(t);
    if (cd) { dir = resolve(dir, cd[1].replace(/^~(?=\/)/, process.env.HOME ?? '~')); continue; }
    const targets = [...t.matchAll(/(?<![0-9&])>{1,2}\s*['"]?([^\s'"<>|&;]+)/g)].map((m) => m[1]);
    const tee = /^tee\s+(?:-a\s+)?['"]?([^\s'"]+)/.exec(t);
    if (tee) targets.push(tee[1]);
    for (const f of targets) if (!f.startsWith('/dev/')) out.push(resolve(dir, f));
  }
  return out;
}

/** Every file this session wrote or edited (Write/Edit tools and shell redirects). */
function filesWrittenBy(transcript: string, cwd: string): Set<string> {
  const files = new Set<string>();
  for (const line of transcript.split('\n')) {
    if (!line.includes('"tool_use"')) continue;
    let e: { type?: string; message?: { content?: { type?: string; name?: string; input?: Record<string, unknown> }[] } };
    try { e = JSON.parse(line); } catch { continue; }
    if (e.type !== 'assistant' || !Array.isArray(e.message?.content)) continue;
    for (const c of e.message!.content!) {
      if (c?.type !== 'tool_use') continue;
      const input = c.input ?? {};
      if (typeof input.file_path === 'string') files.add(resolve(cwd, input.file_path));
      if (c.name === 'Bash' && typeof input.command === 'string') for (const f of filesWrittenByShell(input.command, cwd)) files.add(f);
    }
  }
  return files;
}

/** The live Anchor that last wrote or edited `absFile`, else the Legend. */
export function ownerOf(registry: { agents?: Record<string, Rec> } | null | undefined, absFile: string | undefined, liveIds: Set<string>): { agentId: string; agentName: string; reason: PickTarget['reason'] } {
  const agents = registry?.agents ?? {};
  const legend = { agentId: 'god', agentName: agents.god?.name ?? 'Legend', reason: 'legend' as const };
  if (!absFile) return legend;
  let best: { id: string; at: number } | null = null;
  for (const [id, rec] of Object.entries(agents)) {
    if (id === 'god' || !liveIds.has(id) || !rec.cwd) continue;
    if (rec.provider && rec.provider !== 'claude') continue;
    const p = resolveSession(id, rec)?.path;
    if (!p) continue;
    let text: string;
    try { text = tail(p, 6 * 1024 * 1024); } catch { continue; }
    if (!filesWrittenBy(text, rec.cwd).has(absFile)) continue;
    const mtime = statSync(p).mtimeMs;
    if (!best || mtime > best.at) best = { id, at: mtime };
  }
  return best ? { agentId: best.id, agentName: agents[best.id]?.name ?? best.id, reason: 'edited-file' } : legend;
}
