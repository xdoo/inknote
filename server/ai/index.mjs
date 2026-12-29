import { AiError } from './error.mjs';
import { createGeminiClient } from './gemini.mjs';

// Accepts the env bindings of a Pages Function or a local server-side caller.
export function createAiClient(env, { fetch: fetchImpl = globalThis.fetch } = {}) {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      available: false,
      async generate() {
        throw new AiError('unavailable', 'KI-Funktionen sind ohne konfigurierten API-Schlüssel nicht verfügbar.');
      },
    };
  }
  const timeoutMs = Number(env.AI_TIMEOUT_MS ?? 30000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 300000) {
    throw new AiError('configuration', 'AI_TIMEOUT_MS muss eine ganze Zahl zwischen 1 und 300000 sein.');
  }
  return createGeminiClient({ apiKey, model: env.GEMINI_MODEL, timeoutMs, fetchImpl });
}
