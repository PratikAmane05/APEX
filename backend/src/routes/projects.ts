import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../lib/db.js';
import { projects } from '../schema/index.js';
import { eq, and } from 'drizzle-orm';
import { requireAuth } from '../middleware/auth.js';

const createBody = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
});
const updateBody = createBody.partial();

export async function projectRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get('/projects', { preHandler: requireAuth }, async (request) => {
    const userId = (request.user as any).id;
    return db.query.projects.findMany({ where: eq(projects.userId, userId) });
  });

  fastify.get('/projects/:id', { preHandler: requireAuth }, async (request, reply) => {
    const userId = (request.user as any).id;
    const project = await db.query.projects.findFirst({
      where: and(eq(projects.id, (request.params as any).id), eq(projects.userId, userId)),
    });
    if (!project) return reply.status(404).send({ error: 'Project not found' });
    return project;
  });

  fastify.post('/projects', { preHandler: requireAuth }, async (request, reply) => {
    const userId = (request.user as any).id;
    const body = createBody.safeParse(request.body);
    if (!body.success) return reply.status(400).send({ error: body.error.flatten() });
    const [project] = await db.insert(projects).values({
      userId,
      name: body.data.name,
      description: body.data.description ?? null,
    }).returning();
    return reply.status(201).send(project);
  });

  fastify.patch('/projects/:id', { preHandler: requireAuth }, async (request, reply) => {
    const userId = (request.user as any).id;
    const body = updateBody.safeParse(request.body);
    if (!body.success) return reply.status(400).send({ error: body.error.flatten() });
    const [updated] = await db.update(projects)
      .set({ ...body.data, updatedAt: new Date() })
      .where(and(eq(projects.id, (request.params as any).id), eq(projects.userId, userId)))
      .returning();
    if (!updated) return reply.status(404).send({ error: 'Project not found' });
    return updated;
  });

  fastify.delete('/projects/:id', { preHandler: requireAuth }, async (request, reply) => {
    const userId = (request.user as any).id;
    const [deleted] = await db.delete(projects)
      .where(and(eq(projects.id, (request.params as any).id), eq(projects.userId, userId)))
      .returning({ id: projects.id });
    if (!deleted) return reply.status(404).send({ error: 'Project not found' });
    return reply.status(204).send();
  });
}
