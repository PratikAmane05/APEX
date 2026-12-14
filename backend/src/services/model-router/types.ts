export class ModelRouterError extends Error {
  provider: string;
  code: string;
  retryable: boolean;
  originalError?: unknown;

  constructor(
    message: string,
    provider: string,
    code: string,
    retryable: boolean,
    originalError?: unknown,
  ) {
    super(message);
    this.provider = provider;
    this.code = code;
    this.retryable = retryable;
    this.originalError = originalError;
    this.name = 'ModelRouterError';
  }
}

export interface ModelConfig {
  provider: string;
  model: string;
  apiKey?: string;
  baseUrl?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}
