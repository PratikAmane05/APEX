import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { db } from '../lib/db.js';
import { users } from '../schema/index.js';
import { eq } from 'drizzle-orm';

const authBody = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1).max(100).optional(),
});

export async function authRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.post(
    '/auth/register',
    { config: { rateLimit: { max: 5, timeWindow: '1 hour' } } },
    async (request, reply) => {
      const body = authBody.safeParse(request.body);
      if (!body.success) return reply.status(400).send({ error: body.error.flatten() });
      const { email, password, name } = body.data;
      const existing = await db.query.users.findFirst({ where: eq(users.email, email) });
      if (existing) return reply.status(409).send({ error: 'Email already registered' });
      const passwordHash = await bcrypt.hash(password, 12);
      const [user] = await db.insert(users).values({
        email,
        name: name ?? null,
        passwordHash,
      }).returning({ id: users.id, email: users.email, name: users.name });
      const token = fastify.jwt.sign({ id: user.id, email: user.email }, { expiresIn: '7d' });
      return reply.status(201).send({ token, user });
    },
  );

  fastify.post(
    '/auth/login',
    { config: { rateLimit: { max: 10, timeWindow: '5 minutes' } } },
    async (request, reply) => {
      const body = authBody.omit({ name: true }).safeParse(request.body);
      if (!body.success) return reply.status(400).send({ error: body.error.flatten() });
      const { email, password } = body.data;
      const user = await db.query.users.findFirst({ where: eq(users.email, email) });
      if (!user?.passwordHash) return reply.status(401).send({ error: 'Invalid email or password' });
      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) return reply.status(401).send({ error: 'Invalid email or password' });
      const token = fastify.jwt.sign({ id: user.id, email: user.email }, { expiresIn: '7d' });
      return { token, user: { id: user.id, email: user.email, name: user.name } };
    },
  );
}
