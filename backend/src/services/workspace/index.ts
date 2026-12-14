import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { sessionRedis } from '../../lib/redis.js';
import { WorkspaceError, safeRelative, summarizeTree, listDir } from './fs.js';
import { parseGithubUrl } from './url.js';

const TTL = 172_800;
const BACKEND_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DATA_ROOT = path.join(BACKEND_ROOT, 'data', 'workspaces');

export type WorkspaceKind = 'local' | 'upload' | 'github';

export interface WorkspaceRecord {
  id:         string;
  userId:     string;
  kind:       WorkspaceKind;
  root:       string;
  label:      string;
  githubUrl?: string;
  createdAt:  number;
}

export { parseGithubUrl } from './url.js';

async function save(record: WorkspaceRecord): Promise<void> {
  await sessionRedis.set(`workspace:${record.id}`, JSON.stringify(record), 'EX', TTL);
}

export async function getWorkspace(id: string, userId: string): Promise<WorkspaceRecord> {
  const raw = await sessionRedis.get(`workspace:${id}`);
  if (!raw) throw new WorkspaceError('Workspace expired or not found. Attach it again.');
  const record = JSON.parse(raw) as WorkspaceRecord;
  if (record.userId !== userId) throw new WorkspaceError('That workspace belongs to another user.');
  return record;
}

export async function attachLocal(userId: string, rawPath: string): Promise<WorkspaceRecord> {
  const trimmed = rawPath.trim();
  if (!trimmed) throw new WorkspaceError('Pick a folder first.');
  if (trimmed === '/' || trimmed === path.parse(trimmed).root) {
    throw new WorkspaceError('Pick a project folder, not the whole disk.');
  }
  let real: string;
  try {
    real = await fs.realpath(trimmed);
  } catch {
    throw new WorkspaceError('That folder does not exist.');
  }
  const st = await fs.stat(real);
  if (!st.isDirectory()) throw new WorkspaceError('That path is a file. Pick a folder.');
  const record: WorkspaceRecord = {
    id: randomUUID(),
    userId,
    kind: 'local',
    root: real,
    label: path.basename(real) || real,
    createdAt: Date.now(),
  };
  await save(record);
  return record;
}

export async function attachUploads(
  userId: string,
  files: { path: string; content: string }[],
): Promise<WorkspaceRecord> {
  if (!files.length) throw new WorkspaceError('Upload at least one file.');
  if (files.length > 40) throw new WorkspaceError('Upload at most 40 files at a time.');
  const id = randomUUID();
  const root = path.join(DATA_ROOT, id);
  await fs.mkdir(root, { recursive: true });
  for (const file of files) {
    const rel = safeRelative(file.path);
    if (!rel) throw new WorkspaceError(`Unsafe file name: ${file.path}`);
    if (file.content.length > 200_000) throw new WorkspaceError(`${rel} is too large.`);
    const dest = path.join(root, rel);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, file.content, 'utf8');
  }
  const record: WorkspaceRecord = {
    id,
    userId,
    kind: 'upload',
    root,
    label: `${files.length} uploaded file${files.length === 1 ? '' : 's'}`,
    createdAt: Date.now(),
  };
  await save(record);
  return record;
}

function runGit(args: string[], cwd?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new WorkspaceError('Git clone timed out after 60s.'));
    }, 60_000);
    child.stderr.on('data', (chunk) => {
      err += chunk.toString();
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(new WorkspaceError(error.message.includes('ENOENT') ? 'git is not installed.' : error.message));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new WorkspaceError((err || `git exited ${code}`).slice(0, 400)));
    });
  });
}

export async function attachGithub(userId: string, url: string): Promise<WorkspaceRecord> {
  const parsed = parseGithubUrl(url);
  if (!parsed) throw new WorkspaceError('Use a public https://github.com/owner/repo URL.');
  const id = randomUUID();
  const root = path.join(DATA_ROOT, id);
  await fs.mkdir(DATA_ROOT, { recursive: true });
  const cloneUrl = `https://github.com/${parsed.owner}/${parsed.repo}.git`;
  await runGit(['clone', '--depth', '1', cloneUrl, root]);
  const record: WorkspaceRecord = {
    id,
    userId,
    kind: 'github',
    root,
    label: `${parsed.owner}/${parsed.repo}`,
    githubUrl: cloneUrl,
    createdAt: Date.now(),
  };
  await save(record);
  return record;
}

export async function describeWorkspace(record: WorkspaceRecord) {
  const summary = await summarizeTree(record.root);
  return {
    id:    record.id,
    kind:  record.kind,
    label: record.label,
    files: summary.files,
    tree:  summary.text,
    root:  record.kind === 'local' ? record.root : undefined,
  };
}

export async function browse(rawPath?: string) {
  const start = rawPath?.trim() ? rawPath.trim() : os.homedir();
  let real: string;
  try {
    real = await fs.realpath(start);
  } catch {
    throw new WorkspaceError('That folder does not exist.');
  }
  const st = await fs.stat(real);
  if (!st.isDirectory()) throw new WorkspaceError('Not a folder.');
  const entries = await listDir(real, '.');
  const parent = path.dirname(real);
  return {
    path: real,
    parent: parent === real ? null : parent,
    entries,
  };
}

export function toolInstructions(role: string, label: string, tree: string): string {
  const canWrite = role === 'coder';
  return `
You are working in a real workspace on the user's machine ("${label}"). Do not invent file contents.

Files:
${tree}

To use a tool, emit exactly one tag and then stop:
<tool>{"name":"read_file","path":"relative/path"}</tool>

Tools:
- list_dir {"path":"."}
- read_file {"path":"relative/path","offset":1,"limit":200}
- grep {"pattern":"text or regex","path":"."}
- glob {"pattern":"**/*.ts"}
${canWrite
    ? '- write_file {"path":"relative/path","content":"full new file"}\n- edit_file {"path":"relative/path","old":"exact snippet","new":"replacement"}'
    : 'You are read-only. Describe edits for the Coder instead of writing files.'}

Paths are relative to the workspace. Never use ".." to leave it.
When the task is done, answer in plain text with no tool tag.`.trim();
}
