import { emitToSession } from '../../lib/sse.js';
import { modelRouter } from '../model-router/index.js';
import type { ChatMessage as Message, ModelConfig } from '../model-router/types.js';
import { WorkspaceError, editFile, globFiles, grep, listDir, readFile, writeFile } from '../workspace/fs.js';
import type { WorkspaceRecord } from '../workspace/index.js';

const WRITE_ROLES = new Set(['coder']);
const MAX_ROUNDS = 8;

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

export function extractToolCalls(text: string): ToolCall[] {
  const visible = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const calls: ToolCall[] = [];
  const re = /<tool>\s*([\s\S]*?)\s*<\/tool>/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(visible))) {
    try {
      const parsed = JSON.parse(match[1]) as Record<string, unknown>;
      if (!parsed || typeof parsed.name !== 'string') {
        calls.push({ name: 'invalid', args: { error: 'Tool call needs a name.' } });
      } else {
        calls.push({ name: parsed.name, args: parsed });
      }
    } catch {
      calls.push({ name: 'invalid', args: { error: 'Tool call was not valid JSON.' } });
    }
  }
  return calls.slice(0, 3);
}

async function runTool(workspace: WorkspaceRecord, role: string, call: ToolCall): Promise<string> {
  if (call.name === 'invalid') return String(call.args.error ?? 'Invalid tool call.');
  const rel = typeof call.args.path === 'string' ? call.args.path : '.';
  const pattern = typeof call.args.pattern === 'string' ? call.args.pattern : '';
  try {
    switch (call.name) {
      case 'list_dir':
        return JSON.stringify(await listDir(workspace.root, rel));
      case 'read_file':
        return await readFile(
          workspace.root,
          rel,
          typeof call.args.offset === 'number' ? call.args.offset : 1,
          typeof call.args.limit === 'number' ? call.args.limit : 200,
        );
      case 'grep':
        return await grep(workspace.root, pattern, rel);
      case 'glob':
        return (await globFiles(workspace.root, pattern || '**/*')).join('\n') || 'No files.';
      case 'write_file':
        if (!WRITE_ROLES.has(role)) return 'This student is read-only. Ask the Coder to write the file.';
        return await writeFile(workspace.root, rel, String(call.args.content ?? ''));
      case 'edit_file':
        if (!WRITE_ROLES.has(role)) return 'This student is read-only. Ask the Coder to edit the file.';
        return await editFile(workspace.root, rel, String(call.args.old ?? ''), String(call.args.new ?? ''));
      default:
        return `Unknown tool "${call.name}".`;
    }
  } catch (err) {
    const message = err instanceof WorkspaceError ? err.message : (err instanceof Error ? err.message : 'Tool failed');
    return `Error: ${message}`;
  }
}

export async function runAnchorTurn(opts: {
  sessionId:   string;
  anchorId:    string;
  role:        string;
  messages:    Message[];
  modelConfig: ModelConfig;
  workspace:   WorkspaceRecord | null;
}): Promise<string> {
  const messages = opts.messages;
  let assembled = '';

  for (let round = 0; round < (opts.workspace ? MAX_ROUNDS : 1); round++) {
    let chunk = '';
    const stream = modelRouter.stream(opts.modelConfig, messages);
    for await (const token of stream) {
      chunk += token;
      emitToSession(opts.sessionId, { type: 'token', anchorId: opts.anchorId, token });
    }

    const calls = opts.workspace ? extractToolCalls(chunk) : [];
    assembled += chunk;
    if (!opts.workspace || calls.length === 0) break;

    messages.push({ role: 'assistant', content: chunk });
    const blocks: string[] = [];
    for (const call of calls) {
      const result = await runTool(opts.workspace, opts.role, call);
      const preview = result.split('\n').slice(0, 4).join('\n').slice(0, 280);
      const line = `\n▸ ${call.name} ${typeof call.args.path === 'string' ? call.args.path : ''} — ${preview.split('\n')[0]}\n`;
      emitToSession(opts.sessionId, { type: 'token', anchorId: opts.anchorId, token: line });
      emitToSession(opts.sessionId, {
        type: 'tool',
        anchorId: opts.anchorId,
        name: call.name,
        path: typeof call.args.path === 'string' ? call.args.path : undefined,
        ok: !result.startsWith('Error:'),
        preview,
      });
      assembled += line;
      blocks.push(`### ${call.name}\n${result.slice(0, 12_000)}`);
    }
    messages.push({
      role: 'user',
      content: `Tool results:\n${blocks.join('\n\n')}\n\nContinue the task. If you are finished, answer with no <tool> tag.`,
    });
  }

  return assembled;
}
