import { AiError } from './error.mjs';

const DEFAULT_MODEL = 'gemini-3.1-flash-lite';
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif']);
const TOKEN_FIELDS = {
  inputTokens: 'promptTokenCount',
  outputTokens: 'candidatesTokenCount',
  totalTokens: 'totalTokenCount',
  thinkingTokens: 'thoughtsTokenCount',
  cachedInputTokens: 'cachedContentTokenCount',
  toolInputTokens: 'toolUsePromptTokenCount',
};
const BLOCKED_REASONS = new Set(['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'MODEL_ARMOR']);

function usageFrom(metadata) {
  const counts = Object.entries(TOKEN_FIELDS)
    .map(([name, field]) => [name, metadata?.[field]])
    .filter(([, value]) => Number.isSafeInteger(value) && value >= 0);
  return counts.length ? Object.fromEntries(counts) : null;
}

function requestBody({ text, images = [], schema, maxOutputTokens, stopSequences }) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new AiError('invalid_request', 'Die KI-Anfrage benötigt einen Text.');
  }
  if (!Array.isArray(images)) {
    throw new AiError('invalid_request', 'Bilder müssen als Liste übergeben werden.');
  }
  const parts = [{ text }];
  for (const image of images) {
    if (!IMAGE_TYPES.has(image?.mimeType) || typeof image.data !== 'string' ||
        !image.data.length || image.data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(image.data)) {
      throw new AiError('invalid_request', 'Bilder müssen als Base64-Daten mit einem unterstützten Bildformat übergeben werden.');
    }
    parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } });
  }
  const generationConfig = {};
  if (maxOutputTokens !== undefined) {
    if (!Number.isSafeInteger(maxOutputTokens) || maxOutputTokens < 1) {
      throw new AiError('invalid_request', 'maxOutputTokens muss eine positive ganze Zahl sein.');
    }
    generationConfig.maxOutputTokens = maxOutputTokens;
  }
  if (stopSequences !== undefined) {
    if (!Array.isArray(stopSequences) || stopSequences.length > 5 ||
        stopSequences.some(value => typeof value !== 'string' || !value.length)) {
      throw new AiError('invalid_request', 'stopSequences erlaubt höchstens fünf nichtleere Zeichenfolgen.');
    }
    generationConfig.stopSequences = stopSequences;
  }
  if (schema !== undefined) {
    if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
      throw new AiError('invalid_request', 'Das JSON-Schema muss als Objekt übergeben werden.');
    }
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseJsonSchema = schema;
  }
  return JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig });
}

function apiError(status, body) {
  const usage = usageFrom(body?.usageMetadata);
  if (status === 429) return new AiError('quota', 'Das KI-Kontingent oder Anfragelimit wurde erreicht. Prüfe das Kontingent oder versuche es später erneut.', usage);
  if (status === 408 || status === 504) return new AiError('timeout', 'Der KI-Anbieter hat das Zeitlimit überschritten.', usage);
  const details = body?.error?.details;
  const invalidKey = Array.isArray(details) && details.some(detail => detail?.reason === 'API_KEY_INVALID');
  if (status === 401 || status === 403 || invalidKey) {
    return new AiError('credentials', 'Der API-Schlüssel ist ungültig oder hat keinen Zugriff auf Gemini.', usage);
  }
  if (status === 404) return new AiError('model_unavailable', 'Das konfigurierte Gemini-Modell ist nicht verfügbar.', usage);
  if (status === 400 || status === 413) return new AiError('invalid_request', 'Gemini hat die Anfrage oder Konfiguration abgelehnt.', usage);
  return new AiError('upstream', 'Der KI-Anbieter ist vorübergehend nicht verfügbar.', usage);
}

function parseResult(body, model, schema) {
  const usage = usageFrom(body?.usageMetadata);
  const candidate = body?.candidates?.[0];
  const finishReason = candidate?.finishReason;
  if (body?.promptFeedback?.blockReason || BLOCKED_REASONS.has(finishReason)) {
    throw new AiError('blocked', 'Der KI-Anbieter hat die Anfrage oder Antwort blockiert.', usage);
  }
  if (finishReason === 'MAX_TOKENS') {
    throw new AiError('output_limit', 'Die KI-Antwort wurde am Ausgabelimit abgeschnitten.', usage);
  }
  const parts = candidate?.content?.parts;
  const text = Array.isArray(parts)
    ? parts.filter(part => !part?.thought && typeof part?.text === 'string').map(part => part.text).join('')
    : '';
  if ((finishReason && finishReason !== 'STOP') || !text.trim()) {
    throw new AiError('invalid_response', 'Der KI-Anbieter hat keine vollständige Textantwort geliefert.', usage);
  }
  const result = { text, model: body.modelVersion || model, usage };
  if (schema !== undefined) {
    try {
      result.data = JSON.parse(text);
    } catch {
      throw new AiError('invalid_response', 'Die KI-Antwort enthält kein gültiges JSON.', usage);
    }
  }
  return result;
}

export function createGeminiClient({ apiKey, model = DEFAULT_MODEL, timeoutMs, fetchImpl }) {
  model = model.trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(model)) {
    throw new AiError('configuration', 'GEMINI_MODEL muss eine Gemini-Modell-ID enthalten.');
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  return {
    available: true,
    async generate(request) {
      const body = requestBody(request);
      const controller = new AbortController();
      const signal = request.signal ? AbortSignal.any([controller.signal, request.signal]) : controller.signal;
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        signal.throwIfAborted();
        const response = await fetchImpl(url, {
          method: 'POST',
          redirect: 'error',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
          body,
          signal,
        });
        let payload;
        try {
          payload = await response.json();
        } catch {
          signal.throwIfAborted();
          if (response.ok) throw new AiError('invalid_response', 'Die API-Antwort enthält kein gültiges JSON.');
        }
        signal.throwIfAborted();
        if (!response.ok) throw apiError(response.status, payload);
        return parseResult(payload, model, request.schema);
      } catch (error) {
        if (signal.aborted) {
          if (request.signal?.aborted) throw new AiError('aborted', 'Die KI-Anfrage wurde abgebrochen.');
          throw new AiError('timeout', 'Der KI-Anbieter hat das Zeitlimit überschritten.');
        }
        if (error instanceof AiError) throw error;
        throw new AiError('network', 'Der KI-Anbieter ist über das Netzwerk nicht erreichbar.');
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
