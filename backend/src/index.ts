import 'dotenv/config';
import { validateEnv } from './lib/env.js';
validateEnv();

import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import sensible from '@fastify/sensible';
import rateLimit from '@fastify/rate-limit';
import { healthRoutes } from './routes/health.js';
import { authRoutes } from './routes/auth.js';
import { projectRoutes } from './routes/projects.js';
import { sessionRoutes } from './routes/sessions.js';
import { anchorRoutes } from './routes/anchors.js';
import { modelConfigRoutes } from './routes/model-configs.js';
import { streamRoutes } from './routes/stream.js';
import { closeRedis, sessionRedis } from './lib/redis.js';
import { closeQueues } from './queues/index.js';
import './workers/anchor-worker.js';
import './workers/merge-worker.js';
import './workers/context-worker.js';

const fastify = Fastify({ logger: true });

// CORS — open in dev, locked to FRONTEND_URL in production
await fastify.register(cors, {
  origin: process.env.NODE_ENV === 'production'
    ? (process.env.FRONTEND_URL ?? false)
    : true,
  credentials: true,
});

await fastify.register(jwt, { secret: process.env.JWT_SECRET! });
await fastify.register(sensible);

// Rate limiter — must be registered before routes
await fastify.register(rateLimit, {
  global: false,
  redis: sessionRedis,
});

// Global error handler
fastify.setErrorHandler((error, _request, reply) => {
  fastify.log.error(error);
  const statusCode = (error as any).statusCode ?? 500;
  reply.status(statusCode).send({
    error: statusCode < 500 ? error.message : 'Internal server error',
    ...(process.env.NODE_ENV !== 'production' && { stack: error.stack }),
  });
});

await fastify.register(healthRoutes);
await fastify.register(authRoutes);
await fastify.register(projectRoutes);
await fastify.register(sessionRoutes);
await fastify.register(anchorRoutes);
await fastify.register(modelConfigRoutes);
await fastify.register(streamRoutes);

const port = parseInt(process.env.PORT ?? '3001', 10);
await fastify.listen({ port, host: '0.0.0.0' });
console.log(`Apex backend running on port ${port}`);

async function shutdown(): Promise<void> {
  fastify.log.info('Shutting down gracefully...');
  await fastify.close();
  await closeQueues();
  await closeRedis();
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
