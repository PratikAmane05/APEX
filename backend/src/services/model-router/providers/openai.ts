import OpenAI from 'openai';
import { ModelRouterError } from '../types.js';
import type { ModelConfig, ChatMessage } from '../types.js';

export async function* streamOpenAI(
  config: ModelConfig,
  messages: ChatMessage[],
): AsyncGenerator<string> {
  const client = new OpenAI({ apiKey: config.apiKey });
  const controller = new AbortController();
  const stream = await client.chat.completions.create({
    model: config.model,
    messages,
    stream: true,
    temperature: config.temperature ?? 0.7,
    max_tokens: config.maxTokens ?? 4096,
  }, { signal: controller.signal });
  try {
    for await (const chunk of stream) {
      const token = chunk.choices[0]?.delta?.content;
      if (token) yield token;
    }
  } catch (err: any) {
    if (err?.status === 429) throw new ModelRouterError('Rate limited', 'openai', 'rate_limit', true, err);
    if (err?.status === 401) throw new ModelRouterError('Invalid API key', 'openai', 'auth', false, err);
    throw new ModelRouterError(err.message ?? 'Unknown error', 'openai', 'unknown', true, err);
  }
}
