import { sessionRedis } from '../../lib/redis.js';

const CTX_TTL = 86_400;   // 24h
const SESSION_TTL = 172_800; // 48h

function estimateTokens(text: string): number {
  if (!text) return 0;
  const words = text.trim().split(/\s+/).length;
  const codePunct = (text.match(/[{}();=<>[\]]/g) ?? []).length;
  const cjk = (text.match(/[　-鿿가-힣]/g) ?? []).length;
  return Math.ceil(words * 1.3 + codePunct * 0.7 + cjk * 1.0);
}

interface AnchorContext {
  messages: { role: string; content: string }[];
  lastUpdated: number;
  tokenCount: number;
}

interface SessionState {
  status: string;
  mergeStrategy: string;
  pendingAnchors: string[];
  completedAnchors: string[];
  failedAnchors: string[];
  tokenBudgetUsd: number;
  startedAt: number;
  [key: string]: unknown;
}

export const contextService = {
  async getAnchorContext(sessionId: string, anchorId: string): Promise<AnchorContext> {
    const raw = await sessionRedis.get(`anchor_ctx:${sessionId}:${anchorId}`);
    return raw
      ? JSON.parse(raw)
      : { messages: [], lastUpdated: Date.now(), tokenCount: 0 };
  },

  async setAnchorContext(sessionId: string, anchorId: string, ctx: AnchorContext): Promise<void> {
    ctx.lastUpdated = Date.now();
    await sessionRedis.set(`anchor_ctx:${sessionId}:${anchorId}`, JSON.stringify(ctx), 'EX', CTX_TTL);
  },

  async appendMessage(
    sessionId: string,
    anchorId: string,
    message: { role: string; content: string },
    maxTokens = 4096,
  ): Promise<void> {
    const ctx = await this.getAnchorContext(sessionId, anchorId);
    ctx.messages.push(message);
    ctx.tokenCount += estimateTokens(message.content);

    // Context overflow protection — rolling window
    if (ctx.tokenCount > maxTokens * 0.8) {
      const systemMsg = ctx.messages.find((m) => m.role === 'system');
      const recentMsgs = ctx.messages.filter((m) => m.role !== 'system').slice(-20);
      const olderMsgs = ctx.messages.filter((m) => m.role !== 'system').slice(0, -20);
      if (olderMsgs.length > 0) {
        const summaryContent = `[Earlier context summarized: ${olderMsgs.length} messages covering earlier conversation]`;
        ctx.messages = [
          ...(systemMsg ? [systemMsg] : []),
          { role: 'system', content: summaryContent },
          ...recentMsgs,
        ];
        ctx.tokenCount = estimateTokens(ctx.messages.map((m) => m.content).join(' '));
      }
    }

    await this.setAnchorContext(sessionId, anchorId, ctx);
  },

  async getSessionState(sessionId: string): Promise<SessionState | null> {
    const raw = await sessionRedis.get(`session_state:${sessionId}`);
    return raw ? JSON.parse(raw) : null;
  },

  async setSessionState(sessionId: string, state: SessionState): Promise<void> {
    await sessionRedis.set(`session_state:${sessionId}`, JSON.stringify(state), 'EX', SESSION_TTL);
  },

  async updateSessionState(sessionId: string, update: Partial<SessionState>): Promise<void> {
    const current = await this.getSessionState(sessionId) ?? {
      status: 'pending', mergeStrategy: 'synthesis', pendingAnchors: [],
      completedAnchors: [], failedAnchors: [], tokenBudgetUsd: 0.50, startedAt: Date.now(),
    };
    await this.setSessionState(sessionId, { ...current, ...update });
  },

  async checkRateLimit(userId: string): Promise<void> {
    const windowKey = `rate_limit:${userId}:${Math.floor(Date.now() / 60_000)}`;
    const count = await sessionRedis.incr(windowKey);
    await sessionRedis.expire(windowKey, 60);
    if (count > 20) throw new Error('Rate limit exceeded — max 20 sessions/min');
  },

  async injectContext(
    sessionId: string,
    anchorId: string,
    message: { role: string; content: string },
  ): Promise<'applied' | 'queued'> {
    const lockKey = `ctx_lock:${sessionId}:${anchorId}`;
    const queueKey = `ctx_queue:${sessionId}:${anchorId}`;
    const acquired = await sessionRedis.set(lockKey, '1', 'EX', 5, 'NX');
    if (!acquired) {
      await sessionRedis.rpush(queueKey, JSON.stringify(message));
      return 'queued';
    }
    try {
      await this.appendMessage(sessionId, anchorId, { ...message, content: `[USER INJECTION] ${message.content}` });
      return 'applied';
    } finally {
      await sessionRedis.del(lockKey);
    }
  },

  async drainInjectionQueue(sessionId: string, anchorId: string): Promise<void> {
    const queueKey = `ctx_queue:${sessionId}:${anchorId}`;
    let raw: string | null;
    while ((raw = await sessionRedis.lpop(queueKey)) !== null) {
      const msg = JSON.parse(raw);
      await this.appendMessage(sessionId, anchorId, { ...msg, content: `[USER INJECTION] ${msg.content}` });
    }
  },
};
