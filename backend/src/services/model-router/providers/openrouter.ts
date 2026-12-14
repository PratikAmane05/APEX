import OpenAI from 'openai';
import { ModelRouterError } from '../types.js';
import type { ModelConfig, ChatMessage } from '../types.js';

export async function* streamOpenRouter(
  config: ModelConfig,
  messages: ChatMessage[],
): AsyncGenerator<string> {
  const client = new OpenAI({
    baseURL: 'https://openrouter.ai/api/v1',
    apiKey: config.apiKey,
    defaultHeaders: {
      'HTTP-Referer': 'https://apex.ai',
      'X-Title': 'Apex Multi-Agent Platform',
    },
  });
  try {
    const stream = await client.chat.completions.create({
      model: config.model,
      messages,
      stream: true,
      temperature: config.temperature ?? 0.7,
      max_tokens: config.maxTokens ?? 4096,
    });
    for await (const chunk of stream) {
      const token = chunk.choices[0]?.delta?.content;
      if (token) yield token;
    }
  } catch (err: any) {
    if (err?.status === 429) throw new ModelRouterError('Rate limited', 'openrouter', 'rate_limit', true, err);
    if (err?.status === 401) throw new ModelRouterError('Invalid API key', 'openrouter', 'auth', false, err);
    throw new ModelRouterError(err.message ?? 'Unknown error', 'openrouter', 'unknown', true, err);
  }
}
