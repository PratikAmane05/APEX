import { mkdtemp, mkdir, realpath, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { editFile, readFile, resolveInside, writeFile } from '../services/workspace/fs.js';
import { parseGithubUrl } from '../services/workspace/url.js';
import { extractToolCalls } from '../services/agent-loop/index.js';

let root = '';

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = '';
});

describe('workspace jail', () => {
  it('reads and edits files inside the root', async () => {
    root = await mkdtemp(path.join(tmpdir(), 'apex-ws-'));
    await writeFile(root, 'src/app.ts', 'export const n = 1;\n');
    const read = await readFile(root, 'src/app.ts');
    expect(read).toContain('export const n = 1;');
    await editFile(root, 'src/app.ts', 'n = 1', 'n = 2');
    expect(await readFile(root, 'src/app.ts')).toContain('n = 2');
  });

  it('refuses paths that leave the workspace', async () => {
    root = await mkdtemp(path.join(tmpdir(), 'apex-ws-'));
    await expect(resolveInside(root, '../outside.txt')).rejects.toThrow(/escapes/);
  });

  it('refuses a symlink that points outside', async () => {
    root = await mkdtemp(path.join(tmpdir(), 'apex-ws-'));
    const outside = await mkdtemp(path.join(tmpdir(), 'apex-out-'));
    await symlink(outside, path.join(root, 'leak'));
    await expect(resolveInside(root, 'leak/secret.txt')).rejects.toThrow(/escapes/);
    await rm(outside, { recursive: true, force: true });
  });

  it('allows a new file in a new directory', async () => {
    root = await mkdtemp(path.join(tmpdir(), 'apex-ws-'));
    await mkdir(path.join(root, 'notes'), { recursive: true });
    const target = await resolveInside(root, 'notes/new.md');
    expect(target.startsWith(await realpath(root))).toBe(true);
  });
});

describe('github urls', () => {
  it('accepts public https github urls', () => {
    expect(parseGithubUrl('https://github.com/vercel/next.js')).toEqual({ owner: 'vercel', repo: 'next.js' });
    expect(parseGithubUrl('https://github.com/owner/repo.git')).toEqual({ owner: 'owner', repo: 'repo' });
  });

  it('rejects non-github and local paths', () => {
    expect(parseGithubUrl('https://gitlab.com/a/b')).toBeNull();
    expect(parseGithubUrl('/Users/me/repo')).toBeNull();
    expect(parseGithubUrl('git@github.com:a/b.git')).toBeNull();
  });
});

describe('tool calls', () => {
  it('parses a tool tag and ignores reasoning', () => {
    const text = `<think>try <tool>{"name":"write_file","path":"x"}</tool></think>\n<tool>{"name":"read_file","path":"src/a.ts"}</tool>`;
    expect(extractToolCalls(text)).toEqual([
      { name: 'read_file', args: { name: 'read_file', path: 'src/a.ts' } },
    ]);
  });
});
