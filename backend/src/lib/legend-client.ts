import OpenAI from 'openai';

export interface LegendClient {
  client: OpenAI;
  model: string;
  fastModel: string;
}

// Returns an OpenAI-compatible client pointed at Groq (primary) or OpenRouter (fallback).
export function getLegendClient(): LegendClient {
  if (process.env.GROQ_API_KEY) {
    return {
      client: new OpenAI({
        apiKey: process.env.GROQ_API_KEY,
        baseURL: 'https://api.groq.com/openai/v1',
      }),
      model: 'qwen/qwen3.8-27b',
      fastModel: 'qwen/qwen3.8-27b',
    };
  }
  if (process.env.OPENROUTER_API_KEY) {
    return {
      client: new OpenAI({
        apiKey: process.env.OPENROUTER_API_KEY,
        baseURL: 'https://openrouter.ai/api/v1',
        defaultHeaders: {
          'HTTP-Referer': 'https://apex.ai',
          'X-Title': 'Apex Multi-Agent Platform',
        },
      }),
      model: 'openrouter/free',
      fastModel: 'openrouter/free',
    };
  }
  throw new Error(
    'No free LLM provider configured. Set GROQ_API_KEY or OPENROUTER_API_KEY in .env',
  );
}
