import { db } from '../../lib/db.js';
import { agents } from '../../schema/index.js';
import { eq, and, gt } from 'drizzle-orm';

export const anchorService = {
  async create(input: {
    projectId: string;
    name: string;
    role: string;
    systemPrompt: string;
    modelConfigId: string;
    isLegend?: boolean;
  }) {
    if (input.isLegend) {
      const existing = await db.query.agents.findFirst({
        where: and(eq(agents.projectId, input.projectId), eq(agents.isLegend, true)),
      });
      if (existing) {
        throw new Error(`Project ${input.projectId} already has a Legend anchor.`);
      }
    }
    const [anchor] = await db.insert(agents).values({
      projectId: input.projectId,
      name: input.name,
      role: input.role,
      systemPrompt: input.systemPrompt,
      modelConfigId: input.modelConfigId,
      isLegend: input.isLegend ?? false,
    }).returning();
    return anchor;
  },

  async list(projectId: string, opts?: { limit?: number; cursor?: string }) {
    const limit = Math.min(opts?.limit ?? 50, 100);
    const cursor = opts?.cursor;
    return db.query.agents.findMany({
      where: cursor
        ? and(eq(agents.projectId, projectId), gt(agents.id, cursor))
        : eq(agents.projectId, projectId),
      limit,
      orderBy: agents.id,
    });
  },

  async get(anchorId: string) {
    return db.query.agents.findFirst({ where: eq(agents.id, anchorId) });
  },

  async update(anchorId: string, input: Partial<{ name: string; role: string; systemPrompt: string; modelConfigId: string }>) {
    const [updated] = await db.update(agents)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(agents.id, anchorId))
      .returning();
    return updated;
  },

  async delete(anchorId: string) {
    await db.delete(agents).where(eq(agents.id, anchorId));
  },

  async injectContext(sessionId: string, anchorId: string, content: string) {
    const { contextService } = await import('../context-service/index.js');
    const result = await contextService.injectContext(sessionId, anchorId, { role: 'user', content });
    const { legendEngine } = await import('../legend-engine/index.js');
    await legendEngine.notifyInjection(sessionId, anchorId, content).catch(() => undefined);
    return result;
  },
};
