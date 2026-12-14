import { ModelRouterError } from './types.js';
import { streamOpenAI } from './providers/openai.js';
import { streamAnthropic } from './providers/anthropic.js';
import { streamOllama } from './providers/ollama.js';
import { streamOpenRouter } from './providers/openrouter.js';
import { streamBedrock } from './providers/bedrock.js';
import { streamGroq } from './providers/groq.js';
import { streamCustom } from './providers/custom.js';
import type { ModelConfig, ChatMessage } from './types.js';

export const modelRouter = {
  stream(config: ModelConfig, messages: ChatMessage[]): AsyncIterable<string> {
    switch (config.provider) {
      case 'openai': return streamOpenAI(config, messages);
      case 'anthropic': return streamAnthropic(config, messages);
      case 'openrouter': return streamOpenRouter(config, messages);
      case 'ollama': return streamOllama(config, messages);
      case 'custom': return streamCustom(config, messages);
      case 'bedrock': return streamBedrock(config, messages);
      case 'groq': return streamGroq(config, messages);
      default: throw new ModelRouterError(`Unknown provider: ${config.provider}`, config.provider, 'unknown', false);
    }
  },
};

export { ModelRouterError };
