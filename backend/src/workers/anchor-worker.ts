import { Worker } from 'bullmq';
import { bullmqRedis } from '../lib/redis.js';
import { db } from '../lib/db.js';
import { emitToSession } from '../lib/sse.js';
import { modelRouter } from '../services/model-router/index.js';
import { contextService } from '../services/context-service/index.js';
import { taskAssignments } from '../schema/index.js';
import { eq } from 'drizzle-orm';
import { formatAnchorUserMessage } from '../services/legend-engine/validate.js';
import { onAssignmentSettled } from '../services/legend-engine/scheduler.js';

const API_KEY_PATTERN = /\b(sk-[a-zA-Z0-9]{20,}|sk-ant-[a-zA-Z0-9-]{40,}|ABSK[a-zA-Z0-9_+/-]{20,}={0,2})\b/g;

function scrubApiKeys(text: string): string {
  return text.replace(API_KEY_PATTERN, '[REDACTED]');
}

export const anchorWorker = new Worker('anchor-tasks', async (job) => {
  const { sessionId, anchorId, taskId, taskAssignmentId, contextPacket } = job.data;

  // Idempotency check — skip if already completed
  const existing = await db.query.taskAssignments.findFirst({
    where: eq(taskAssignments.id, taskAssignmentId),
  });
  if (existing?.output && existing.status === 'done') {
    await onAssignmentSettled(sessionId, taskId ?? existing.taskId, 'done');
    return { anchorId, output: existing.output };
  }

  await db.update(taskAssignments)
    .set({ status: 'running', startedAt: new Date() })
    .where(eq(taskAssignments.id, taskAssignmentId));

  const ctx = await contextService.getAnchorContext(sessionId, anchorId);
  if (ctx.messages.length === 0 && contextPacket.instruction) {
    ctx.messages.push({
      role: 'system',
      content: `You are a ${contextPacket.anchorRole} agent. ${contextPacket.projectContext ? `Project context: ${contextPacket.projectContext}` : ''}`,
    });
  }
  ctx.messages.push({ role: 'user', content: formatAnchorUserMessage(contextPacket) });

  await job.updateProgress(10);
  const stream = modelRouter.stream(contextPacket.modelConfig, ctx.messages as any);
  let fullOutput = '';
  let tokenCount = 0;

  for await (const token of stream) {
    fullOutput += token;
    tokenCount++;
    emitToSession(sessionId, { type: 'token', anchorId, token });
    if (tokenCount % 50 === 0) await job.updateProgress(Math.min(90, 10 + tokenCount / 10));
  }

  const safeOutput = scrubApiKeys(fullOutput);
  const estimatedTokens = Math.ceil(safeOutput.length / 4);

  await db.update(taskAssignments).set({
    output: safeOutput,
    status: 'done',
    tokensUsed: estimatedTokens,
    completedAt: new Date(),
  }).where(eq(taskAssignments.id, taskAssignmentId));

  ctx.messages.push({ role: 'assistant', content: safeOutput });
  ctx.tokenCount = ctx.messages.reduce((s, m) => s + Math.ceil(m.content.length / 4), 0);
  await contextService.setAnchorContext(sessionId, anchorId, ctx);
  await contextService.drainInjectionQueue(sessionId, anchorId);

  emitToSession(sessionId, { type: 'done', anchorId, output: safeOutput });
  await job.updateProgress(100);
  await onAssignmentSettled(sessionId, taskId ?? existing?.taskId ?? contextPacket.taskId, 'done');
  return { anchorId, output: safeOutput };
}, {
  connection: bullmqRedis,
  concurrency: 10,
});

anchorWorker.on('failed', async (job, err: any) => {
  if (!job) return;
  const { taskAssignmentId, anchorId, sessionId, taskId, contextPacket } = job.data;
  await db.update(taskAssignments).set({
    status: 'failed',
    errorMessage: err.message,
    completedAt: new Date(),
  }).where(eq(taskAssignments.id, taskAssignmentId));
  emitToSession(sessionId, {
    type: 'error',
    anchorId,
    message: err.message,
    retryable: err.retryable ?? true,
  });
  const settledTaskId = taskId ?? contextPacket?.taskId;
  const attempts = job.opts.attempts ?? 1;
  if (settledTaskId && job.attemptsMade >= attempts) {
    await onAssignmentSettled(sessionId, settledTaskId, 'failed');
  }
});

export async function closeAnchorWorker(): Promise<void> {
  await anchorWorker.close();
}
