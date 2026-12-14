/**
 * Mantle · Bedrock gateway backend for the OpenCode engine.
 *
 * The gateway (default https://bedrock-mantle.us-east-1.api.aws/v1) speaks
 * OpenAI-compatible `/chat/completions` for a subset of its catalog — verified
 * live 2026-09-25 against: deepseek.v3.2, deepseek.v3.1, moonshotai.kimi-k2.5,
 * qwen.qwen3-235b-a22b-2507, google.gemma-3-27b-it. Anthropic models on the same
 * gateway reject BOTH /chat/completions and /responses, so they are NOT listed:
 * a model the gateway cannot serve must never appear as a pick (cf. the
 * OpenCode silent-fallback incident documented on the opencode preset).
 *
 * Wiring (mirrors the Ollama-local `local` provider block in spawnAgentCore):
 * OpenCode `--model mantle/<id>` resolves against a per-agent `mantle` provider
 * block in OPENCODE_CONFIG_CONTENT. Unlike Ollama the gateway requires auth, so
 * the block carries `apiKey` explicitly: @ai-sdk/openai-compatible does NOT
 * fall back to env (proven live — no Authorization header is sent without it),
 * and guessing otherwise re-creates the silent-fallback class of bug.
 *
 * Secrecy: the key is stored WRITE-ONLY under `apikey:mantle` (BACKEND_KEY_ENV)
 * and materialized MAIN-ONLY here at spawn, exactly like the other BYOK
 * backends. It lands inside the per-agent opencode config — the same trust
 * boundary as Crush's pre-seeded provider+model+key — never in logs or IPC.
 */

export const MANTLE_DEFAULT_BASE_URL = 'https://bedrock-mantle.us-east-1.api.aws/v1';

/** Gateway model ids verified live against /chat/completions. */
export const MANTLE_CHAT_MODELS: string[] = [
  'deepseek.v3.2',
  'deepseek.v3.1',
  'moonshotai.kimi-k2.5',
  'qwen.qwen3-235b-a22b-2507',
  'google.gemma-3-27b-it'
];

export const MANTLE_DEFAULT_MODEL = 'mantle/deepseek.v3.2';

/** 'mantle/deepseek.v3.2' → 'deepseek.v3.2'; non-mantle slugs → null. */
export function mantleModelId(modelSlug: string): string | null {
  if (!modelSlug.startsWith('mantle/')) return null;
  const id = modelSlug.slice('mantle/'.length);
  return id ? id : null;
}

export interface MantleProviderBlock {
  npm: string;
  name: string;
  options: { baseURL: string; apiKey: string };
  models: Record<string, { name: string }>;
}

/** The `provider.mantle` block for OPENCODE_CONFIG_CONTENT. */
export function mantleProviderBlock(baseURL: string, apiKey: string): MantleProviderBlock {
  const models: Record<string, { name: string }> = {};
  for (const id of MANTLE_CHAT_MODELS) models[id] = { name: id };
  return {
    npm: '@ai-sdk/openai-compatible',
    name: 'Mantle · Bedrock gateway',
    options: { baseURL, apiKey },
    models
  };
}

/**
 * Force English replies for Mantle models (DeepSeek/Kimi default to Chinese on
 * bare prompts). Appends to the `--prompt` arg value in place; returns a new
 * array, never mutates. No-op when no `--prompt` flag is present.
 */
export function withMantleEnglish(args: string[]): string[] {
  const i = args.indexOf('--prompt');
  if (i < 0 || i + 1 >= args.length) return args;
  const suffix = '\n\nAlways respond in English, regardless of the input language.';
  if (args[i + 1].includes('Always respond in English')) return args;
  const next = [...args];
  next[i + 1] = `${args[i + 1]}${suffix}`;
  return next;
}
