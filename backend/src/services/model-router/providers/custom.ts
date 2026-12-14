import OpenAI from 'openai';
import { ModelRouterError } from '../types.js';
import type { ModelConfig, ChatMessage } from '../types.js';

export async function* streamCustom(
  config: ModelConfig,
  messages: ChatMessage[],
): AsyncGenerator<string> {
  if (!config.baseUrl) {
    throw new ModelRouterError('baseUrl required for custom provider', 'custom', 'unknown', false);
  }
  const client = new OpenAI({
    baseURL: config.baseUrl,
    apiKey: config.apiKey ?? 'no-key',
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
    throw new ModelRouterError(err.message ?? 'Unknown error', 'custom', 'unknown', true, err);
  }
}
