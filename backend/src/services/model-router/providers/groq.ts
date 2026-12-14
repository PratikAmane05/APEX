import OpenAI from 'openai';
import { ModelRouterError } from '../types.js';
import type { ModelConfig, ChatMessage } from '../types.js';

export async function* streamGroq(
  config: ModelConfig,
  messages: ChatMessage[],
): AsyncGenerator<string> {
  const apiKey = config.apiKey?.trim() || process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new ModelRouterError(
      'Groq API key missing. Set apiKey on the model config or GROQ_API_KEY in .env',
      'groq', 'auth', false,
    );
  }
  const client = new OpenAI({
    baseURL: config.baseUrl?.trim() || 'https://api.groq.com/openai/v1',
    apiKey,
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
    if (err?.status === 429) throw new ModelRouterError('Rate limited', 'groq', 'rate_limit', true, err);
    if (err?.status === 401) throw new ModelRouterError('Invalid API key', 'groq', 'auth', false, err);
    throw new ModelRouterError(err.message ?? 'Unknown error', 'groq', 'unknown', true, err);
  }
}
