import { detectCycle } from './graph.js';

export interface PlanTask {
  id: string;
  title: string;
  description: string;
  anchor_role: string;
  depends_on?: string[];
  priority?: number;
}

export interface AnchorEntry {
  id: string;
  role: string;
  name: string;
  model: string;
  provider: string;
  systemPrompt: string;
}

export interface ContextPacket {
  sessionId: string;
  taskId: string;
  anchorId: string;
  anchorRole: string;
  instruction: string;
  projectContext?: string;
  relevantMemory: unknown[];
  dependencyOutputs: { taskId: string; title: string; anchorId: string; output: string | null }[];
  constraints: {
    maxTokens: number;
    temperature: number;
    outputFormat: string;
  };
  modelConfig: {
    provider: string;
    model: string;
    apiKey?: string;
    baseUrl?: string;
  };
}

export function validatePlan(
  result: { tasks: PlanTask[]; mergeStrategy: string },
  anchors: AnchorEntry[],
): { tasks: PlanTask[]; warnings: { type: string; message: string }[] } {
  const warnings: { type: string; message: string }[] = [];
  const { tasks } = result;

  if (tasks.length > 8) {
    throw new Error(`Legend created ${tasks.length} tasks — maximum is 8. Ask Legend to consolidate.`);
  }

  const cycle = detectCycle(tasks.map((t) => ({ ...t, depends_on: t.depends_on ?? [], dependsOn: t.depends_on ?? [], status: 'pending' as const })));
  if (cycle) {
    throw new Error(`Task graph contains a cycle: ${cycle.join(' → ')}`);
  }

  for (const task of tasks) {
    if ((task.depends_on ?? []).includes(task.id)) {
      throw new Error(`Task "${task.id}" depends on itself.`);
    }
  }

  if (tasks.length === 1) {
    warnings.push({ type: 'low_parallelism', message: 'Only one task — parallelism is not being used.' });
  }

  const allSequential = tasks.every((t) => t.depends_on && t.depends_on.length > 0);
  if (tasks.length > 1 && allSequential) {
    warnings.push({ type: 'fully_sequential', message: 'All tasks have dependencies — the plan is fully sequential. Consider parallelizing where possible.' });
  }

  for (const task of tasks) {
    const wordCount = task.description.trim().split(/\s+/).length;
    if (wordCount < 20) {
      warnings.push({ type: 'under_specified', message: `Task "${task.id}" description is under-specified (${wordCount} words). Legend should expand it.` });
    }
  }

  const taskIds = new Set(tasks.map((t) => t.id));
  for (const task of tasks) {
    for (const dep of task.depends_on ?? []) {
      if (!taskIds.has(dep)) {
        throw new Error(`Task "${task.id}" depends on "${dep}" which doesn't exist in the plan.`);
      }
    }
  }

  return { tasks, warnings };
}

export function formatAnchorUserMessage(packet: ContextPacket): string {
  if (packet.dependencyOutputs.length === 0) return packet.instruction;
  const upstream = packet.dependencyOutputs
    .map((d) => `### ${d.title}\n${d.output}`)
    .join('\n\n');
  return `${packet.instruction}\n\n---\nUpstream task outputs. Use these as input; do not redo work already completed.\n\n${upstream}`;
}

export function buildContextPackets(
  sessionId: string,
  tasks: PlanTask[],
  anchors: AnchorEntry[],
  taskDbIds: Map<string, string>,
  anchorIds: Map<string, string>,
  projectDescription: string,
  modelConfigMap: Map<string, any>,
  dependencyOutputsByTaskId: Map<string, any> = new Map(),
): ContextPacket[] {
  return tasks.map((task) => {
    const anchorId = anchorIds.get(task.anchor_role) ?? '';
    const taskDbId = taskDbIds.get(task.id) ?? task.id;
    const modelCfg = modelConfigMap.get(task.anchor_role);
    const depOutputs = (task.depends_on ?? [])
      .map((dep) => dependencyOutputsByTaskId.get(taskDbIds.get(dep) ?? dep))
      .filter((d): d is NonNullable<typeof d> => Boolean(d));
    return {
      sessionId,
      taskId: taskDbId,
      anchorId,
      anchorRole: task.anchor_role,
      instruction: task.description,
      projectContext: projectDescription,
      relevantMemory: [],
      dependencyOutputs: depOutputs,
      constraints: {
        maxTokens: modelCfg?.maxTokens ?? 4096,
        temperature: modelCfg?.temperature ?? 0.7,
        outputFormat: 'text',
      },
      modelConfig: {
        provider: modelCfg?.provider ?? 'anthropic',
        model: modelCfg?.model ?? 'claude-haiku-4-5-20251001',
        apiKey: modelCfg?.apiKey,
        baseUrl: modelCfg?.baseUrl,
      },
    };
  });
}
