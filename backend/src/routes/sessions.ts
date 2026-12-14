import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../lib/db.js';
import { sessions, projects, tasks, taskAssignments } from '../schema/index.js';
import { eq, and } from 'drizzle-orm';
import { legendEngine } from '../services/legend-engine/index.js';
import { contextService } from '../services/context-service/index.js';
import { emitToSession } from '../lib/sse.js';
import { requireAuth } from '../middleware/auth.js';

const startSessionBody = z.object({
  projectId: z.string().uuid(),
  userInput: z.string().min(1).max(10_000),
});

export async function sessionRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.post('/session/start', { preHandler: requireAuth }, async (request, reply) => {
    const userId = (request.user as any).id;
    const body = startSessionBody.safeParse(request.body);
    if (!body.success) return reply.status(400).send({ error: body.error.flatten() });
    const { projectId, userInput } = body.data;

    const project = await db.query.projects.findFirst({
      where: and(eq(projects.id, projectId), eq(projects.userId, userId)),
    });
    if (!project) return reply.status(403).send({ error: 'Forbidden' });

    try {
      await contextService.checkRateLimit(userId);
    } catch {
      return reply.status(429).send({ error: 'Rate limit exceeded — max 20 sessions/min' });
    }

    const [session] = await db.insert(sessions).values({
      projectId,
      userId,
      userInput,
      status: 'pending',
    }).returning();

    await contextService.setSessionState(session.id, {
      status: 'pending',
      mergeStrategy: 'synthesis',
      pendingAnchors: [],
      completedAnchors: [],
      failedAnchors: [],
      tokenBudgetUsd: 0.50,
      startedAt: Date.now(),
    });

    legendEngine.run(session.id, userInput, projectId).catch(async (err: any) => {
      fastify.log.error({ sessionId: session.id, err: err.message }, '[Legend] session failed');
      emitToSession(session.id, {
        type: 'error',
        message: `The Teacher hit a problem: ${err.message ?? 'unknown error'}`,
        retryable: true,
      });
      await db
        .update(sessions)
        .set({ status: 'failed', completedAt: new Date() })
        .where(eq(sessions.id, session.id))
        .catch(() => undefined);
    });

    return reply.status(201).send({ sessionId: session.id });
  });

  fastify.get('/session/:id', { preHandler: requireAuth }, async (request, reply) => {
    const userId = (request.user as any).id;
    const session = await db.query.sessions.findFirst({
      where: eq(sessions.id, (request.params as any).id),
    });
    if (!session) return reply.status(404).send({ error: 'Session not found' });
    if (session.userId !== userId) return reply.status(403).send({ error: 'Forbidden' });
    return session;
  });

  fastify.get('/session/:id/details', { preHandler: requireAuth }, async (request, reply) => {
    const userId = (request.user as any).id;
    const session = await db.query.sessions.findFirst({
      where: eq(sessions.id, (request.params as any).id),
    });
    if (!session) return reply.status(404).send({ error: 'Session not found' });
    if (session.userId !== userId) return reply.status(403).send({ error: 'Forbidden' });

    const sessionTasks = await db.query.tasks.findMany({
      where: eq(tasks.sessionId, session.id),
    });
    const assignments = await db.query.taskAssignments.findMany({
      where: eq(taskAssignments.sessionId, session.id),
      with: { agent: { with: { modelConfig: true } } },
    });

    const desks = sessionTasks.map((t) => {
      const a = assignments.find((x) => x.taskId === t.id);
      return {
        taskId: t.id,
        title: t.title,
        status: t.status,
        output: (a as any)?.output ?? null,
        anchorId: (a as any)?.agentId ?? null,
        anchorName: (a as any)?.agent?.name ?? null,
        anchorRole: (a as any)?.agent?.role ?? null,
        model: (a as any)?.agent?.modelConfig?.model ?? null,
        provider: (a as any)?.agent?.modelConfig?.provider ?? null,
      };
    });

    return { session, desks };
  });
}
