import type { FastifyInstance } from 'fastify';
import { db } from '../lib/db.js';
import { sessionRedis } from '../lib/redis.js';
import { sql } from 'drizzle-orm';

export async function healthRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/health', async () => {
    const [dbCheck, redisCheck] = await Promise.allSettled([
      db.execute(sql`SELECT 1`),
      sessionRedis.ping(),
    ]);
    const ok = dbCheck.status === 'fulfilled' && redisCheck.status === 'fulfilled';
    const status = ok ? 'ok' : 'degraded';
    return {
      status,
      db: dbCheck.status,
      redis: redisCheck.status,
      time: new Date().toISOString(),
    };
  });
}
