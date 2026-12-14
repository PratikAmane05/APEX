import type { FastifyInstance } from 'fastify';
import { getOrCreateEmitter, removeEmitter } from '../lib/sse.js';
import { db } from '../lib/db.js';
import { sessions } from '../schema/index.js';
import { eq } from 'drizzle-orm';

export async function streamRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/session/:id/stream', async (request, reply) => {
    const { id: sessionId } = request.params as any;
    // EventSource can't send Authorization headers, so accept JWT via ?token= as well
    const header = request.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : (request.query as any).token;
    if (!token) return reply.status(401).send({ error: 'Unauthorized' });

    let user: any;
    try {
      user = fastify.jwt.verify(token);
    } catch {
      return reply.status(401).send({ error: 'Unauthorized' });
    }

    const session = await db.query.sessions.findFirst({ where: eq(sessions.id, sessionId) });
    if (!session) return reply.status(404).send({ error: 'Session not found' });
    if (session.userId !== user.id) return reply.status(403).send({ error: 'Forbidden' });

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const emitter = getOrCreateEmitter(sessionId);
    const send = (event: unknown) => {
      reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
    };
    emitter.on('event', send);

    // Heartbeat every 15s — prevents load balancers killing idle connections
    const heartbeat = setInterval(() => {
      reply.raw.write(`data: ${JSON.stringify({ type: 'heartbeat' })}\n\n`);
    }, 15_000);

    request.socket.on('close', () => {
      clearInterval(heartbeat);
      emitter.off('event', send);
      if (emitter.listenerCount('event') === 0) {
        removeEmitter(sessionId);
      }
    });

    await new Promise<void>((resolve) => request.socket.once('close', resolve));
  });
}
