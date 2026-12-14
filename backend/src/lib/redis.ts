import { Redis } from 'ioredis';

export const sessionRedis = new Redis(process.env.REDIS_URL!, {
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: false,
});

// Separate connection for BullMQ — BLPOP blocks this connection
export const bullmqRedis = new Redis(process.env.BULLMQ_REDIS_URL!, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

sessionRedis.on('error', (err: Error) => console.error('[sessionRedis]', err.message));
bullmqRedis.on('error', (err: Error) => console.error('[bullmqRedis]', err.message));

export async function closeRedis(): Promise<void> {
  await sessionRedis.quit();
  await bullmqRedis.quit();
}
