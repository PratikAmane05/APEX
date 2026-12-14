import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { WorkspaceError } from '../services/workspace/fs.js';
import {
  attachGithub,
  attachLocal,
  attachUploads,
  browse,
  describeWorkspace,
} from '../services/workspace/index.js';

function userId(request: { user: unknown }): string {
  return (request.user as { id: string }).id;
}

export async function workspaceRoutes(fastify: FastifyInstance) {
  fastify.post('/workspace/local', { preHandler: requireAuth }, async (request, reply) => {
    const body = z.object({ path: z.string().min(1).max(1024) }).safeParse(request.body);
    if (!body.success) return reply.status(400).send({ error: 'Provide a folder path.' });
    try {
      const record = await attachLocal(userId(request), body.data.path);
      return await describeWorkspace(record);
    } catch (err) {
      const message = err instanceof WorkspaceError ? err.message : 'Could not open that folder.';
      return reply.status(400).send({ error: message });
    }
  });

  fastify.post('/workspace/github', { preHandler: requireAuth }, async (request, reply) => {
    const body = z.object({ url: z.string().min(1).max(300) }).safeParse(request.body);
    if (!body.success) return reply.status(400).send({ error: 'Provide a GitHub URL.' });
    try {
      const record = await attachGithub(userId(request), body.data.url);
      return await describeWorkspace(record);
    } catch (err) {
      const message = err instanceof WorkspaceError ? err.message : 'Could not clone that repository.';
      return reply.status(400).send({ error: message });
    }
  });

  fastify.post('/workspace/upload', { preHandler: requireAuth }, async (request, reply) => {
    const body = z.object({
      files: z.array(z.object({
        path: z.string().min(1).max(240),
        content: z.string().max(200_000),
      })).min(1).max(40),
    }).safeParse(request.body);
    if (!body.success) return reply.status(400).send({ error: 'Upload text files (max 40, 200KB each).' });
    try {
      const record = await attachUploads(userId(request), body.data.files);
      return await describeWorkspace(record);
    } catch (err) {
      const message = err instanceof WorkspaceError ? err.message : 'Could not save the upload.';
      return reply.status(400).send({ error: message });
    }
  });

  fastify.get('/workspace/browse', { preHandler: requireAuth }, async (request, reply) => {
    const query = z.object({ path: z.string().max(1024).optional() }).safeParse(request.query);
    if (!query.success) return reply.status(400).send({ error: 'Bad path.' });
    try {
      return await browse(query.data.path);
    } catch (err) {
      const message = err instanceof WorkspaceError ? err.message : 'Could not list that folder.';
      return reply.status(400).send({ error: message });
    }
  });
}
