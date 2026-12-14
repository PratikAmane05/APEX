import { EventEmitter } from 'events';

const sessionEmitters = new Map<string, EventEmitter>();

export function getOrCreateEmitter(sessionId: string): EventEmitter {
  let emitter = sessionEmitters.get(sessionId);
  if (!emitter) {
    emitter = new EventEmitter();
    emitter.setMaxListeners(50);
    sessionEmitters.set(sessionId, emitter);
  }
  return emitter;
}

export function emitToSession(sessionId: string, event: unknown): void {
  const emitter = sessionEmitters.get(sessionId);
  emitter?.emit('event', event);
}

export function removeEmitter(sessionId: string): void {
  sessionEmitters.delete(sessionId);
}

export function cleanupSession(sessionId: string): void {
  const emitter = sessionEmitters.get(sessionId);
  if (emitter) {
    emitter.removeAllListeners();
    sessionEmitters.delete(sessionId);
  }
}
