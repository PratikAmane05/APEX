import { db } from '../../lib/db.js';
import { sessionRedis } from '../../lib/redis.js';
import { emitToSession } from '../../lib/sse.js';
import { decryptKey } from '../../lib/crypto.js';
import { getQueues } from '../../queues/index.js';
import {
  agents, sessions, tasks, taskAssignments, projects,
} from '../../schema/index.js';
import { eq, inArray } from 'drizzle-orm';
import { selectReadyTaskIds, selectSkipTaskIds } from './graph.js';
import { buildContextPackets } from './validate.js';

async function withScheduleLock(sessionId: string, fn: () => Promise<void>): Promise<void> {
  const key = `sched_lock:${sessionId}`;
  for (let attempt = 0; attempt < 25; attempt++) {
    const acquired = await sessionRedis.set(key, '1', 'EX', 20, 'NX');
    if (acquired) {
      try {
        await fn();
      } finally {
        await sessionRedis.del(key);
      }
      return;
    }
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 40));
  }
  throw new Error(`Could not acquire schedule lock for session ${sessionId}`);
}

async function loadRuntime(projectId: string) {
  const [projectAgents, project] = await Promise.all([
    db.query.agents.findMany({
      where: eq(agents.projectId, projectId),
      with: { modelConfig: true },
    }),
    db.query.projects.findFirst({ where: eq(projects.id, projectId) }),
  ]);
  const working = projectAgents.filter((a) => !a.isLegend);
  const anchorRoster = working.map((a) => ({
    id: a.id,
    name: a.name,
    role: a.role,
    model: (a as any).modelConfig?.model ?? 'unknown',
    provider: (a as any).modelConfig?.provider ?? 'openrouter',
    systemPrompt: a.systemPrompt,
  }));
  const anchorIds = new Map(working.map((a) => [a.role, a.id]));
  const roleByAgentId = new Map(working.map((a) => [a.id, a.role]));
  const modelCfgMap = new Map(working.map((a) => [
    a.role,
    {
      provider: (a as any).modelConfig?.provider ?? 'openrouter',
      model: (a as any).modelConfig?.model ?? 'openrouter/free',
      apiKey: (a as any).modelConfig?.apiKeyEnc
        ? (() => { try { return decryptKey((a as any).modelConfig.apiKeyEnc); } catch { return undefined; } })()
        : undefined,
      baseUrl: (a as any).modelConfig?.baseUrl ?? undefined,
      maxTokens: (a as any).modelConfig?.maxTokens ?? 4096,
      temperature: Number((a as any).modelConfig?.temperature ?? 0.7),
    },
  ]));
  return {
    projectDescription: project?.description ?? '',
    anchorRoster,
    anchorIds,
    roleByAgentId,
    modelCfgMap,
  };
}

async function enqueueReadyUnlocked(sessionId: string): Promise<void> {
  const session = await db.query.sessions.findFirst({ where: eq(sessions.id, sessionId) });
  if (!session || session.status === 'done' || session.status === 'failed') return;

  const sessionTasks = await db.query.tasks.findMany({ where: eq(tasks.sessionId, sessionId) });
  const assignments = await db.query.taskAssignments.findMany({
    where: eq(taskAssignments.sessionId, sessionId),
  });

  const graph = sessionTasks.map((t) => ({
    id: t.id,
    status: t.status,
    dependsOn: t.dependsOn,
    title: t.title,
  }));

  const skipIds = selectSkipTaskIds(graph);
  if (skipIds.length > 0) {
    await db.update(tasks).set({ status: 'skipped' }).where(inArray(tasks.id, skipIds));
    await db.update(taskAssignments)
      .set({ status: 'skipped', errorMessage: 'Skipped because an upstream task failed', completedAt: new Date() })
      .where(inArray(taskAssignments.taskId, skipIds));
    for (const id of skipIds) {
      const task = sessionTasks.find((t) => t.id === id);
      emitToSession(sessionId, {
        type: 'skipped',
        taskId: id,
        message: `Skipped "${task?.title ?? id}" because an upstream task failed.`,
      });
    }
    for (const t of graph) {
      if (skipIds.includes(t.id)) t.status = 'skipped';
    }
  }

  const readyIds = selectReadyTaskIds(graph);
  if (readyIds.length === 0) return;

  const runtime = await loadRuntime(session.projectId);
  const doneAssignments = assignments.filter((a) => a.status === 'done' && a.output);
  const outputsByTaskId = new Map<string, any>();
  for (const a of doneAssignments) {
    const task = sessionTasks.find((t) => t.id === a.taskId);
    outputsByTaskId.set(a.taskId, {
      taskId: a.taskId,
      title: task?.title ?? a.taskId,
      anchorId: a.agentId,
      output: a.output,
    });
  }

  const { anchorTasksQueue } = await getQueues();
  const identity = new Map(sessionTasks.map((t) => [t.id, t.id]));

  for (const taskId of readyIds) {
    const task = sessionTasks.find((t) => t.id === taskId);
    const assignment = assignments.find((a) => a.taskId === taskId);
    if (!task || !assignment) continue;
    const role = runtime.roleByAgentId.get(assignment.agentId);
    if (!role) continue;

    const raw = {
      id: task.id,
      title: task.title,
      description: assignment.instruction,
      anchor_role: role,
      depends_on: task.dependsOn ?? [],
      priority: task.priority ?? 3,
    };

    const [packet] = buildContextPackets(
      sessionId, [raw], runtime.anchorRoster, identity,
      runtime.anchorIds, runtime.projectDescription, runtime.modelCfgMap, outputsByTaskId,
    );
    packet.anchorId = assignment.agentId;

    await db.update(tasks).set({ status: 'running' }).where(eq(tasks.id, taskId));
    try {
      await anchorTasksQueue.add('anchor-task', {
        sessionId,
        anchorId: assignment.agentId,
        taskId,
        taskAssignmentId: assignment.id,
        contextPacket: packet,
      }, { attempts: 3, backoff: { type: 'exponential', delay: 2000 } });
    } catch (err) {
      await db.update(tasks).set({ status: 'pending' }).where(eq(tasks.id, taskId));
      throw err;
    }

    if (packet.dependencyOutputs.length > 0) {
      const from = packet.dependencyOutputs.map((d) => d.title).join(', ');
      emitToSession(sessionId, {
        type: 'handoff',
        taskId,
        anchorId: assignment.agentId,
        message: `Handed ${from} → "${task.title}".`,
      });
    }
  }
}

async function maybeEnqueueMergeUnlocked(sessionId: string): Promise<void> {
  const sessionTasks = await db.query.tasks.findMany({ where: eq(tasks.sessionId, sessionId) });
  const stillOpen = sessionTasks.some((t) => t.status === 'pending' || t.status === 'running');
  if (stillOpen) return;

  const claimed = await sessionRedis.set(`merge_enqueued:${sessionId}`, '1', 'EX', 86_400, 'NX');
  if (!claimed) return;

  const session = await db.query.sessions.findFirst({ where: eq(sessions.id, sessionId) });
  if (!session) return;

  await db.update(sessions).set({ status: 'merging' }).where(eq(sessions.id, sessionId));
  const { legendMergeQueue } = await getQueues();
  await legendMergeQueue.add('legend-merge', {
    sessionId,
    mergeStrategy: session.mergeStrategy ?? 'synthesis',
    userInput: session.userInput,
  }, { attempts: 2, backoff: { type: 'exponential', delay: 2000 } });
}

export async function enqueueReadyTasks(sessionId: string): Promise<void> {
  await withScheduleLock(sessionId, async () => {
    await enqueueReadyUnlocked(sessionId);
    await maybeEnqueueMergeUnlocked(sessionId);
  });
}

export async function onAssignmentSettled(
  sessionId: string,
  taskId: string,
  outcome: 'done' | 'failed',
): Promise<void> {
  await withScheduleLock(sessionId, async () => {
    await db.update(tasks).set({ status: outcome }).where(eq(tasks.id, taskId));
    await enqueueReadyUnlocked(sessionId);
    await maybeEnqueueMergeUnlocked(sessionId);
  });
}
