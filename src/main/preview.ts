/**
 * Live preview of the project the agents are building.
 *
 * - startPreview(cwd): runs the project's own dev server (`npm run dev`, else
 *   `npm start`, installing dependencies first when node_modules is missing),
 *   or — for a plain static site with an index.html and no package.json — a
 *   tiny built-in static server. The first http://localhost URL the server
 *   prints becomes the preview URL. One server per project folder.
 * - changedFiles(cwd): the most recently modified files in the project (what
 *   the agents just wrote), with git status letters when it is a repo.
 *
 * Everything runs as the user, in the user's project folder, with the user's
 * login-shell PATH — the same as typing the command in a terminal there.
 */
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { existsSync, readFileSync, statSync, readdirSync, createReadStream } from 'node:fs';
import { join, relative, extname, resolve, sep } from 'node:path';
import { userShellPath } from './shellEnv';
import { hardKillTree } from './procKill';

export interface PreviewStatus {
  running: boolean;
  starting: boolean;
  url: string | null;
  command: string | null;
  /** Last ~80 lines of server output (for errors / "what is it doing"). */
  log: string[];
  error: string | null;
}

interface Session {
  child?: ChildProcess;
  server?: Server;
  status: PreviewStatus;
}

const sessions = new Map<string, Session>();
const LOG_MAX = 80;
// Strip ANSI colour codes so we can find URLs in Vite/Next/CRA output.
// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
const URL_RE = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]):\d+[^\s'")]*/i;

function blank(): PreviewStatus {
  return { running: false, starting: false, url: null, command: null, log: [], error: null };
}

export function previewStatus(cwd: string): PreviewStatus {
  return { ...(sessions.get(cwd)?.status ?? blank()) };
}

function pushLog(s: Session, chunk: string): void {
  for (const raw of chunk.replace(ANSI, '').split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (!line) continue;
    s.status.log.push(line);
    if (!s.status.url) {
      const m = URL_RE.exec(line);
      if (m) {
        s.status.url = m[0].replace('0.0.0.0', 'localhost').replace(/[.,]+$/, '');
        s.status.starting = false;
        s.status.running = true;
      }
    }
  }
  if (s.status.log.length > LOG_MAX) s.status.log.splice(0, s.status.log.length - LOG_MAX);
}

function pickCommand(cwd: string): { cmd: string; label: string } | 'static' | null {
  const pkgPath = join(cwd, 'package.json');
  if (existsSync(pkgPath)) {
    let scripts: Record<string, string> = {};
    try { scripts = (JSON.parse(readFileSync(pkgPath, 'utf8')).scripts ?? {}) as Record<string, string>; } catch { /* bad json */ }
    const run = scripts.dev ? 'npm run dev' : scripts.start ? 'npm start' : scripts.preview ? 'npm run preview' : null;
    if (!run) return existsSync(join(cwd, 'index.html')) ? 'static' : null;
    const install = existsSync(join(cwd, 'node_modules')) ? '' : 'npm install && ';
    return { cmd: `${install}${run}`, label: `${install}${run}` };
  }
  if (existsSync(join(cwd, 'index.html'))) return 'static';
  return null;
}

/** Folders never worth looking in for an app to preview. */
const APP_SKIP = new Set(['node_modules', '.git', 'hive', 'dist', 'build', 'out', '.next', '.vite', 'coverage',
  'roster-backups', '.claude', '.venv', 'venv', '__pycache__', 'target']);

/**
 * Where the app actually lives. Agents often scaffold it in a subfolder of the
 * project (e.g. `<project>/judging-app`), so when the project folder itself has
 * nothing to run, look one and then two levels down and take the most recently
 * changed folder that does. Returns the project folder when nothing is found.
 */
export function findAppRoot(cwd: string): string {
  if (pickCommand(cwd)) return cwd;
  const subdirs = (dir: string): string[] => {
    try {
      return readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !APP_SKIP.has(e.name) && !e.name.startsWith('.'))
        .map((e) => join(dir, e.name));
    } catch { return []; }
  };
  const mtime = (d: string) => {
    try { return statSync(existsSync(join(d, 'package.json')) ? join(d, 'package.json') : join(d, 'index.html')).mtimeMs; } catch { return 0; }
  };
  for (const level of [subdirs(cwd), subdirs(cwd).flatMap(subdirs)]) {
    const apps = level.filter((d) => pickCommand(d)).sort((a, b) => mtime(b) - mtime(a));
    if (apps.length) return apps[0];
  }
  return cwd;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm',
};

function startStatic(cwd: string, s: Session): Promise<void> {
  const root = resolve(cwd);
  return new Promise((done) => {
    const server = createServer((req, res) => {
      let rel = decodeURIComponent((req.url ?? '/').split('?')[0]);
      if (rel.endsWith('/')) rel += 'index.html';
      const abs = resolve(root, '.' + rel);
      if (abs !== root && !abs.startsWith(root + sep)) { res.writeHead(403).end(); return; }
      let file = abs;
      try { if (statSync(file).isDirectory()) file = join(file, 'index.html'); } catch { /* 404 below */ }
      if (!existsSync(file)) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; }
      res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      createReadStream(file).pipe(res);
    });
    // Bind loopback only: the preview is for this machine, not the network.
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      s.server = server;
      s.status = { ...s.status, running: true, starting: false, url: `http://localhost:${port}/`, command: 'built-in static server' };
      pushLog(s, `Serving ${root} at http://localhost:${port}/`);
      done();
    });
  });
}

export async function startPreview(cwd: string): Promise<PreviewStatus> {
  if (!cwd || !existsSync(cwd)) return { ...blank(), error: 'Project folder not found.' };
  const existing = sessions.get(cwd);
  if (existing && (existing.status.running || existing.status.starting)) return previewStatus(cwd);

  const s: Session = { status: { ...blank(), starting: true } };
  sessions.set(cwd, s);
  // The session stays keyed by the project folder; the server runs where the app is.
  const appRoot = findAppRoot(cwd);
  const pick = pickCommand(appRoot);
  if (!pick) {
    s.status = { ...blank(), error: 'Nothing to preview yet: no package.json with a dev/start script and no index.html in this folder or its subfolders.' };
    return previewStatus(cwd);
  }
  if (appRoot !== cwd) pushLog(s, `App found in ${relative(cwd, appRoot)}/`);
  if (pick === 'static') { await startStatic(appRoot, s); return previewStatus(cwd); }

  s.status.command = appRoot === cwd ? pick.label : `cd ${relative(cwd, appRoot)} && ${pick.label}`;
  pushLog(s, `$ ${s.status.command}`);
  const env = { ...process.env, PATH: userShellPath(), BROWSER: 'none', FORCE_COLOR: '0', CI: '' };
  const shell = process.platform === 'win32' ? 'cmd.exe' : '/bin/sh';
  const args = process.platform === 'win32' ? ['/d', '/s', '/c', pick.cmd] : ['-c', pick.cmd];
  const child = spawn(shell, args, { cwd: appRoot, env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
  s.child = child;
  child.stdout?.on('data', (b: Buffer) => pushLog(s, b.toString()));
  child.stderr?.on('data', (b: Buffer) => pushLog(s, b.toString()));
  child.on('exit', (code) => {
    if (sessions.get(cwd) !== s) return;
    pushLog(s, `[server exited with code ${code}]`);
    s.status.running = false;
    s.status.starting = false;
    if (!s.status.url || code) s.status.error = `The dev server stopped (exit code ${code}). See the log below.`;
    s.child = undefined;
  });
  child.on('error', (e) => { s.status.error = String(e); s.status.starting = false; });
  return previewStatus(cwd);
}

export function stopPreview(cwd: string): PreviewStatus {
  const s = sessions.get(cwd);
  if (s?.child?.pid) hardKillTree(s.child.pid);
  s?.server?.close();
  sessions.delete(cwd);
  return blank();
}

export function stopAllPreviews(): void {
  for (const cwd of [...sessions.keys()]) stopPreview(cwd);
}

// ─── changed files ───────────────────────────────────────────────────────────

export interface ChangedFile { rel: string; mtime: number; size: number; git?: string }

const SKIP = new Set(['node_modules', '.git', 'hive', 'dist', 'build', 'out', '.next', '.vite', 'coverage',
  '.turbo', '.cache', 'roster-backups', '.claude', '.venv', 'venv', '__pycache__', 'target', '.DS_Store']);
const SKIP_FILES = new Set(['roster.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'dump.rdb']);
const MAX_SCAN = 5000;

function gitPorcelain(cwd: string): Promise<Map<string, string>> {
  return new Promise((done) => {
    execFile('git', ['status', '--porcelain', '-uall'], { cwd, timeout: 5000, maxBuffer: 4 << 20 }, (err, out) => {
      const map = new Map<string, string>();
      if (!err) for (const line of out.split('\n')) {
        if (line.length < 4) continue;
        const code = line.slice(0, 2).trim() || 'M';
        const path = line.slice(3).split(' -> ').pop()!.replace(/^"|"$/g, '');
        map.set(path, code === '??' ? 'new' : code);
      }
      done(map);
    });
  });
}

export async function changedFiles(cwd: string, limit = 60): Promise<ChangedFile[]> {
  if (!cwd || !existsSync(cwd)) return [];
  const out: ChangedFile[] = [];
  let scanned = 0;
  const walk = (dir: string) => {
    let entries: import('node:fs').Dirent[];
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (scanned++ > MAX_SCAN) return;
      if (SKIP.has(e.name) || (e.name.startsWith('.') && e.name !== '.gitignore' && e.name !== '.env.example')) continue;
      const abs = join(dir, e.name);
      if (e.isDirectory()) { walk(abs); continue; }
      if (!e.isFile() || SKIP_FILES.has(e.name)) continue;
      try { const st = statSync(abs); out.push({ rel: relative(cwd, abs), mtime: st.mtimeMs, size: st.size }); } catch { /* raced */ }
    }
  };
  walk(cwd);
  out.sort((a, b) => b.mtime - a.mtime);
  const top = out.slice(0, limit);
  if (existsSync(join(cwd, '.git'))) {
    const g = await gitPorcelain(cwd);
    for (const f of top) { const code = g.get(f.rel.split(sep).join('/')); if (code) f.git = code; }
  }
  return top;
}
