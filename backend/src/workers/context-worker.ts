import { Worker } from 'bullmq';
import { bullmqRedis } from '../lib/redis.js';
import { contextService } from '../services/context-service/index.js';

export const contextWorker = new Worker('context-updates', async (job) => {
  const { sessionId, anchorId, message } = job.data;
  const result = await contextService.injectContext(sessionId, anchorId, message);
  return { sessionId, anchorId, result };
}, {
  connection: bullmqRedis,
  concurrency: 5,
});

contextWorker.on('failed', (job: any, err: Error) => {
  console.error(`[contextWorker] Job ${job?.id} failed:`, err.message);
});

export async function closeContextWorker(): Promise<void> {
  await contextWorker.close();
}
