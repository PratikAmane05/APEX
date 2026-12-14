/**
 * What this run has cost so far, per agent — for the cost meter.
 *
 * Each agent's spend is summed from its own Claude Code session transcript
 * (filtered by session id, so agents sharing a folder are not double counted)
 * and priced per model by the fallback table in pricing.ts. These are
 * ESTIMATES from token counts, labelled as such in the UI. Agents on other
 * engines have no transcript we can read and are reported with `known: false`.
 */
import { readAgentUsage } from './transcript';
import { resolveSessions } from './sessionLocate';

export interface AgentCost {
  id: string;
  name: string;
  isGod: boolean;
  archived: boolean;
  model?: string;
  /** False when the engine leaves no transcript we can price. */
  known: boolean;
  usd: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface RunCosts {
  agents: AgentCost[];
  totalUsd: number;
  totalTokens: number;
  /** Soft budget from Settings (USD), if set. */
  budgetUsd?: number;
}

interface RegistryLike {
  agents?: Record<string, {
    name?: string; cwd?: string; sessionId?: string; provider?: string; isGod?: boolean; archived?: boolean; role?: string;
  }>;
}

export function readRunCosts(registry: RegistryLike | null | undefined, budgetUsd?: number): RunCosts {
  const agents: AgentCost[] = [];
  for (const [id, rec] of Object.entries(registry?.agents ?? {})) {
    const isGod = id === 'god' || rec.isGod === true || rec.role === 'god';
    const base = { id, name: rec.name || id, isGod, archived: rec.archived === true };
    const claude = !rec.provider || rec.provider === 'claude';
    // All of its sessions: a restart or /clear starts a new one, and the run's
    // spend includes the old ones.
    const sessions = claude ? resolveSessions(id, { ...rec, isGod }) : [];
    if (!claude || !rec.cwd || !sessions.length) {
      agents.push({ ...base, known: false, usd: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
      continue;
    }
    const a: AgentCost = { ...base, known: true, usd: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    for (const s of sessions) {
      const u = readAgentUsage(rec.cwd, { sessionId: s.sessionId });
      a.usd += u.estimatedCostUsd; a.input += u.inputTokens; a.output += u.outputTokens;
      a.cacheRead += u.cacheReadTokens; a.cacheWrite += u.cacheWriteTokens;
      if (u.model) a.model = u.model;
    }
    agents.push(a);
  }
  agents.sort((a, b) => Number(b.isGod) - Number(a.isGod) || b.usd - a.usd);
  const totalUsd = agents.reduce((n, a) => n + a.usd, 0);
  const totalTokens = agents.reduce((n, a) => n + a.input + a.output + a.cacheRead + a.cacheWrite, 0);
  return { agents, totalUsd, totalTokens, budgetUsd: budgetUsd && budgetUsd > 0 ? budgetUsd : undefined };
}
