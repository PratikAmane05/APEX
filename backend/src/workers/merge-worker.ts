import { Worker } from 'bullmq';
import { bullmqRedis } from '../lib/redis.js';
import { legendEngine } from '../services/legend-engine/index.js';
import { cleanupSession, emitToSession } from '../lib/sse.js';
import { db } from '../lib/db.js';
import { sessions, taskAssignments } from '../schema/index.js';
import { eq, sum } from 'drizzle-orm';

export const mergeWorker = new Worker('legend-merge', async (job) => {
  const { sessionId, mergeStrategy, userInput } = job.data;
  await legendEngine.merge(sessionId, mergeStrategy, userInput);

  // Roll up token counts from all task assignments into session totals
  try {
    const rows = await db
      .select({ total: sum(taskAssignments.tokensUsed) })
      .from(taskAssignments)
      .where(eq(taskAssignments.sessionId, sessionId));
    const totalTokens = Number(rows[0]?.total ?? 0);
    if (totalTokens > 0) {
      await db.update(sessions).set({ totalTokens }).where(eq(sessions.id, sessionId));
    }
  } catch (costErr: any) {
    console.warn('[mergeWorker] Could not roll up token totals:', costErr.message);
  }

  cleanupSession(sessionId);
  return { sessionId, merged: true };
}, {
  connection: bullmqRedis,
  concurrency: 2,
});

mergeWorker.on('failed', async (job: any, err: Error) => {
  console.error(`[mergeWorker] Job ${job?.id} failed:`, err.message);
  if (!job) return;
  const { sessionId } = job.data;
  try {
    await db.update(sessions)
      .set({ status: 'failed', completedAt: new Date() })
      .where(eq(sessions.id, sessionId));
    emitToSession(sessionId, {
      type: 'error',
      message: `Merge failed: ${err.message}`,
      retryable: false,
    });
  } catch { /* best-effort */ }
  cleanupSession(sessionId);
});

export async function closeMergeWorker(): Promise<void> {
  await mergeWorker.close();
}
