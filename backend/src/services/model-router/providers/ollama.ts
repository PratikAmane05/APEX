import { ModelRouterError } from '../types.js';
import type { ModelConfig, ChatMessage } from '../types.js';

export async function* streamOllama(
  config: ModelConfig,
  messages: ChatMessage[],
): AsyncGenerator<string> {
  const baseUrl = config.baseUrl ?? 'http://localhost:11434';
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.model,
      messages,
      stream: true,
      options: {
        temperature: config.temperature ?? 0.7,
        num_predict: config.maxTokens ?? 4096,
      },
    }),
  });
  if (!response.ok) {
    throw new ModelRouterError(
      `Ollama error: ${response.status}`,
      'ollama',
      response.status === 404 ? 'model_unavailable' : 'unknown',
      true,
    );
  }
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const parsed = JSON.parse(line);
        if (parsed?.message?.content) yield parsed.message.content;
        if (parsed?.done) return;
      }
    }
  } finally {
    reader.cancel();
  }
}
