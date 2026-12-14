import { getLegendClient } from '../../lib/legend-client.js';
import { buildLegendSystemPrompt } from './prompt.js';
import type { AnchorRosterEntry } from './prompt.js';

function checkVaguenessHeuristic(input: string): number {
  const trimmed = input.trim();
  const words = trimmed.split(/\s+/).length;
  if (words <= 4) return 0.85;
  const hasActionVerb = /\b(write|create|build|fix|analyse|analyze|summarize|research|find|generate|explain|list|compare|review|test|update|refactor|debug)\b/i.test(trimmed);
  const hasSpecificNoun = /\b(code|function|class|file|report|article|plan|email|script|query|api|test|doc|readme|diagram|summary|draft)\b/i.test(trimmed);
  if (hasActionVerb && hasSpecificNoun && words >= 8) return 0.2;
  if (hasActionVerb && words >= 6) return 0.35;
  if (words >= 12) return 0.4;
  return 0.55;
}

async function checkVagueness(userInput: string): Promise<number> {
  const heuristicScore = checkVaguenessHeuristic(userInput);
  // Only call the LLM if the heuristic is ambiguous (0.35–0.65 range)
  if (heuristicScore < 0.35 || heuristicScore > 0.65) return heuristicScore;
  try {
    const { client, fastModel } = getLegendClient();
    const response = await client.chat.completions.create({
      model: fastModel,
      max_tokens: 10,
      messages: [{
        role: 'user',
        content: `Rate the actionability of this request on a scale of 0.0 (very specific) to 1.0 (very vague). Reply with ONLY a decimal number, nothing else.\n\nRequest: "${userInput}"`,
      }],
    });
    const raw = response.choices[0]?.message?.content ?? String(heuristicScore);
    const text = raw.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    const score = parseFloat(text);
    return isNaN(score) ? heuristicScore : Math.min(1, Math.max(0, score));
  } catch {
    return heuristicScore;
  }
}

function cleanJson(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/^```(?:json)?\s*/m, '')
    .replace(/\s*```\s*$/m, '')
    .trim();
}

const JSON_SCHEMA_INSTRUCTIONS = `
Return ONLY a valid JSON object with these exact keys:
{
  "merge_strategy": one of "synthesis" | "cascade" | "concat" | "vote" | "first_valid",
  "tasks": [
    {
      "id": "short-slug",
      "title": "Task title",
      "description": "Detailed description of what this anchor must produce",
      "anchor_role": "which anchor role handles this",
      "depends_on": [],
      "priority": 3
    }
  ],
  "clarification_needed": null or a string question if input is too vague
}
No markdown, no explanation — raw JSON only.`;

export async function decompose(
  userInput: string,
  anchors: AnchorRosterEntry[],
  projectDescription?: string,
) {
  const vaguenessScore = await checkVagueness(userInput);
  const { client, model } = getLegendClient();
  const systemPrompt = buildLegendSystemPrompt(anchors, projectDescription) + JSON_SCHEMA_INSTRUCTIONS;
  const safeUserInput = `<user_request>${userInput}</user_request>`;
  const response = await client.chat.completions.create({
    model,
    max_tokens: 2048,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: safeUserInput },
    ],
  });
  const raw = response.choices[0]?.message?.content ?? '{}';
  const input = JSON.parse(cleanJson(raw));
  if (vaguenessScore >= 0.6 && !input.clarification_needed) {
    input.clarification_needed = 'Could you provide more details about what you need?';
  }
  return {
    mergeStrategy: input.merge_strategy ?? 'synthesis',
    tasks: input.tasks ?? [],
    clarificationNeeded: input.clarification_needed ?? undefined,
  };
}

export async function suggestTaskUpdates(params: {
  userInput: string;
  injection: { anchorRole: string; content: string };
  completed: { title: string; output: string | null }[];
  pending: { id: string; title: string; description: string }[];
}) {
  if (params.pending.length === 0) {
    return { note: 'No pending tasks to update.', task_updates: [] };
  }
  const { client, model } = getLegendClient();
  const completedBlock = params.completed.length
    ? params.completed.map((c) => `### ${c.title}\n${c.output}`).join('\n\n')
    : '(none yet)';
  const pendingBlock = params.pending
    .map((p) => `- id: ${p.id}\n  title: ${p.title}\n  description: ${p.description}`)
    .join('\n');
  const response = await client.chat.completions.create({
    model,
    max_tokens: 1024,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content: 'You are Legend. A user injected extra context mid-run. Update pending task descriptions if needed. Return ONLY JSON: {"note":"string","task_updates":[{"task_id":"uuid","description":"updated instruction"}]} . Use empty task_updates if no change. Only reference pending task ids.',
      },
      {
        role: 'user',
        content: `Original request:\n<user_request>${params.userInput}</user_request>\n\nInjection into ${params.injection.anchorRole}:\n${params.injection.content}\n\nCompleted outputs:\n${completedBlock}\n\nPending tasks:\n${pendingBlock}`,
      },
    ],
  });
  const raw = response.choices[0]?.message?.content ?? '{}';
  const parsed = JSON.parse(cleanJson(raw));
  return {
    note: typeof parsed.note === 'string' ? parsed.note : 'Legend reviewed the injection.',
    task_updates: Array.isArray(parsed.task_updates) ? parsed.task_updates : [],
  };
}
