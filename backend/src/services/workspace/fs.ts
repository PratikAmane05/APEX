import fs from 'node:fs/promises';
import path from 'node:path';

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', '.next', 'coverage', '.turbo', 'build']);
const MAX_READ_CHARS = 80_000;
const MAX_WRITE_CHARS = 200_000;
const MAX_MATCHES = 40;

export class WorkspaceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceError';
  }
}

function assertInside(rootReal: string, candidate: string) {
  const rel = path.relative(rootReal, candidate);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new WorkspaceError('Path escapes the workspace');
  }
}

/** Resolve a relative path and refuse anything outside the workspace root. */
export async function resolveInside(root: string, rel = '.'): Promise<string> {
  const rootReal = await fs.realpath(root);
  const requested = path.resolve(rootReal, rel || '.');
  let existing = requested;
  let suffix = '';

  while (true) {
    try {
      const real = await fs.realpath(existing);
      const finalPath = suffix ? path.resolve(real, suffix) : real;
      assertInside(rootReal, finalPath);
      return finalPath;
    } catch (err) {
      if (err instanceof WorkspaceError) throw err;
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      const parent = path.dirname(existing);
      if (parent === existing) throw new WorkspaceError('Path escapes the workspace');
      suffix = path.join(path.basename(existing), suffix);
      existing = parent;
    }
  }
}

export async function listDir(root: string, rel = '.') {
  const dir = await resolveInside(root, rel);
  const st = await fs.stat(dir);
  if (!st.isDirectory()) throw new WorkspaceError('Not a directory');
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.name !== '.git')
    .slice(0, 200)
    .map((e) => ({
      name: e.name,
      kind: e.isDirectory() ? 'dir' as const : 'file' as const,
    }))
    .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1));
}

export async function readFile(root: string, rel: string, offset = 1, limit = 200): Promise<string> {
  const file = await resolveInside(root, rel);
  const st = await fs.stat(file);
  if (st.isDirectory()) throw new WorkspaceError('That path is a directory — use list_dir');
  if (st.size > 1_500_000) throw new WorkspaceError('File is too large to read');
  const buf = await fs.readFile(file);
  if (buf.subarray(0, 8000).includes(0)) return '[binary file skipped]';
  const lines = buf.toString('utf8').split('\n');
  const start = Math.max(1, offset);
  const slice = lines.slice(start - 1, start - 1 + Math.min(limit, 400));
  const body = slice.join('\n').slice(0, MAX_READ_CHARS);
  const end = start + slice.length - 1;
  return `${rel}  lines ${start}-${end} of ${lines.length}\n${body}`;
}

async function walk(dir: string, rootReal: string, out: string[], cap: number) {
  if (out.length >= cap) return;
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (out.length >= cap) return;
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full, rootReal, out, cap);
    } else if (entry.isFile()) {
      out.push(path.relative(rootReal, full));
    }
  }
}

export async function globFiles(root: string, pattern: string): Promise<string[]> {
  const rootReal = await fs.realpath(root);
  const files: string[] = [];
  await walk(rootReal, rootReal, files, 2000);
  const re = globToRegExp(pattern);
  return files.filter((f) => re.test(f.split(path.sep).join('/'))).slice(0, 80);
}

function globToRegExp(pattern: string): RegExp {
  const normalized = pattern.split(path.sep).join('/');
  const body = normalized
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '::DS::')
    .replace(/\*/g, '[^/]*')
    .replace(/::DS::/g, '.*');
  return new RegExp(`^${body}$`);
}

export async function grep(root: string, pattern: string, rel = '.'): Promise<string> {
  if (!pattern.trim()) throw new WorkspaceError('grep needs a pattern');
  let re: RegExp;
  try {
    re = new RegExp(pattern, 'i');
  } catch {
    re = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }
  const start = await resolveInside(root, rel);
  const rootReal = await fs.realpath(root);
  const files: string[] = [];
  const st = await fs.stat(start);
  if (st.isDirectory()) await walk(start, rootReal, files, 1500);
  else files.push(path.relative(rootReal, start));

  const hits: string[] = [];
  for (const relFile of files) {
    if (hits.length >= MAX_MATCHES) break;
    const full = path.join(rootReal, relFile);
    let text: string;
    try {
      const buf = await fs.readFile(full);
      if (buf.length > 1_000_000 || buf.subarray(0, 4000).includes(0)) continue;
      text = buf.toString('utf8');
    } catch {
      continue;
    }
    const lines = text.split('\n');
    for (let i = 0; i < lines.length && hits.length < MAX_MATCHES; i++) {
      if (re.test(lines[i])) hits.push(`${relFile}:${i + 1}: ${lines[i].slice(0, 240)}`);
    }
  }
  return hits.length ? hits.join('\n') : 'No matches.';
}

export async function writeFile(root: string, rel: string, content: string): Promise<string> {
  if (content.length > MAX_WRITE_CHARS) throw new WorkspaceError('Content is too large to write');
  const file = await resolveInside(root, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content, 'utf8');
  return `Wrote ${content.split('\n').length} lines to ${rel}`;
}

export async function editFile(root: string, rel: string, oldText: string, newText: string): Promise<string> {
  if (!oldText) throw new WorkspaceError('edit_file needs the exact text to replace');
  const file = await resolveInside(root, rel);
  const current = await fs.readFile(file, 'utf8');
  const at = current.indexOf(oldText);
  if (at < 0) throw new WorkspaceError('Old text was not found. Read the file and copy the exact snippet.');
  const next = current.slice(0, at) + newText + current.slice(at + oldText.length);
  if (next.length > MAX_WRITE_CHARS * 4) throw new WorkspaceError('Edited file would be too large');
  await fs.writeFile(file, next, 'utf8');
  return `Edited ${rel}`;
}

export async function summarizeTree(root: string, maxLines = 70): Promise<{ text: string; files: number }> {
  const rootReal = await fs.realpath(root);
  const files: string[] = [];
  await walk(rootReal, rootReal, files, 400);
  const shown = files.slice(0, maxLines).map((f) => f.split(path.sep).join('/'));
  const extra = files.length > shown.length ? `\n… and ${files.length - shown.length} more files` : '';
  return {
    text: (shown.join('\n') || '(empty workspace)') + extra,
    files: files.length,
  };
}

export function safeRelative(name: string): string | null {
  const norm = name.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm || norm.split('/').some((part) => !part || part === '..' || part === '.')) return null;
  return norm;
}
