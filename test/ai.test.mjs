import assert from 'node:assert/strict';
import test from 'node:test';
import { createAiClient } from '../server/ai/index.mjs';

const key = 'simulated-secret';
const env = { GEMINI_API_KEY: key };
const answer = (text, usageMetadata, finishReason = 'STOP') => ({
  candidates: [{ finishReason, content: { parts: [{ text }] } }],
  usageMetadata,
});
const client = (result) => createAiClient(env, { fetch: async () => Response.json(result) });

test('KI ohne Schlüssel deaktiviert, ohne Netzwerkzugriff', async () => {
  let calls = 0;
  const ai = createAiClient({ GEMINI_API_KEY: '  ', GEMINI_MODEL: ' ' }, {
    fetch: async () => { calls++; },
  });
  assert.equal(ai.available, false);
  await assert.rejects(ai.generate({ text: 'Hallo' }), { code: 'unavailable' });
  assert.equal(calls, 0);
});

test('Textanfrage verwendet konfiguriertes Modell und Parameter und erfasst gemeldete Token', async () => {
  const ai = createAiClient({ ...env, GEMINI_MODEL: 'custom-model' }, {
    fetch: async (url, options) => {
      assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/custom-model:generateContent');
      assert.equal(options.method, 'POST');
      assert.equal(options.redirect, 'error');
      assert.equal(options.headers['x-goog-api-key'], key);
      assert.equal(options.headers['content-type'], 'application/json');
      assert.equal(options.body.includes(key), false);
      assert.deepEqual(JSON.parse(options.body), {
        contents: [{ role: 'user', parts: [{ text: 'Hallo' }] }],
        generationConfig: { maxOutputTokens: 25, stopSequences: ['ENDE'] },
      });
      return Response.json({
        candidates: [{ finishReason: 'STOP', content: { parts: [
          { text: 'Interne Überlegung', thought: true }, { text: 'Guten ' }, { text: 'Tag' },
        ] } }],
        modelVersion: 'custom-model-version',
        usageMetadata: {
          promptTokenCount: 19, candidatesTokenCount: 7, totalTokenCount: 29,
          thoughtsTokenCount: 3, cachedContentTokenCount: 0,
        },
      });
    },
  });
  assert.equal(ai.available, true);
  assert.deepEqual(await ai.generate({ text: 'Hallo', maxOutputTokens: 25, stopSequences: ['ENDE'] }), {
    text: 'Guten Tag', model: 'custom-model-version',
    usage: { inputTokens: 19, outputTokens: 7, totalTokens: 29, thinkingTokens: 3, cachedInputTokens: 0 },
  });
});

test('mehrere Bilder bleiben in Reihenfolge, JSON-Schema und strukturierte Antwort bleiben erhalten', async () => {
  const images = [{ mimeType: 'image/png', data: 'AAAA' }, { mimeType: 'image/jpeg', data: 'AQID' }];
  const schema = { type: 'object', properties: { count: { type: 'integer' } }, required: ['count'] };
  const ai = createAiClient(env, {
    fetch: async (url, { body }) => {
      assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent');
      assert.deepEqual(JSON.parse(body), {
        contents: [{ role: 'user', parts: [{ text: 'Zähle die Bilder' }, ...images.map(inlineData => ({ inlineData }))] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema },
      });
      return Response.json(answer('{"count":2}'));
    },
  });
  assert.deepEqual(await ai.generate({ text: 'Zähle die Bilder', images, schema }), {
    text: '{"count":2}', data: { count: 2 }, model: 'gemini-3.1-flash-lite', usage: null,
  });
});

test('teilweise gemeldete Token werden weder ergänzt noch geschätzt', async () => {
  const result = await client(answer('Hallo', { promptTokenCount: 5 })).generate({ text: 'Hallo' });
  assert.deepEqual(result.usage, { inputTokens: 5 });
});

test('API-Fehler werden verständlich klassifiziert und geben Anbieterdetails nicht aus', async () => {
  for (const [status, code, message] of [
    [400, 'invalid_request', /Anfrage oder Konfiguration/],
    [403, 'credentials', /API-Schlüssel/],
    [404, 'model_unavailable', /Modell/],
    [429, 'quota', /Kontingent/],
    [500, 'upstream', /vorübergehend/],
    [504, 'timeout', /Zeitlimit/],
  ]) {
    const ai = createAiClient(env, {
      fetch: async () => Response.json({ error: { message: key } }, { status }),
    });
    await assert.rejects(ai.generate({ text: 'Hallo' }), error =>
      error.code === code && message.test(error.message) && !error.message.includes(key));
  }
  const invalidKey = createAiClient(env, {
    fetch: async () => Response.json({
      error: { message: key, details: [{ reason: 'API_KEY_INVALID' }] },
    }, { status: 400 }),
  });
  await assert.rejects(invalidKey.generate({ text: 'Hallo' }), { code: 'credentials' });
  const plainQuota = createAiClient(env, { fetch: async () => new Response('Limit', { status: 429 }) });
  await assert.rejects(plainQuota.generate({ text: 'Hallo' }), { code: 'quota' });
});

test('Netzwerkfehler und defekte Transportdaten sind unterscheidbar', async () => {
  const offline = createAiClient(env, { fetch: async () => { throw new Error(key); } });
  await assert.rejects(offline.generate({ text: 'Hallo' }), {
    code: 'network', message: 'Der KI-Anbieter ist über das Netzwerk nicht erreichbar.',
  });
  const invalid = createAiClient(env, { fetch: async () => new Response('<html>') });
  await assert.rejects(invalid.generate({ text: 'Hallo' }), { code: 'invalid_response' });
});

test('blockierte, leere, abgeschnittene und ungültige JSON-Antworten werden verworfen', async () => {
  const request = { text: 'Hallo', schema: { type: 'object' } };
  for (const [body, code] of [
    [{ promptFeedback: { blockReason: 'SAFETY' } }, 'blocked'],
    [answer('', undefined, 'RECITATION'), 'blocked'],
    [answer(''), 'invalid_response'],
    [answer('{', { totalTokenCount: 9 }, 'MAX_TOKENS'), 'output_limit'],
    [answer('defektes JSON', { totalTokenCount: 10 }), 'invalid_response'],
  ]) {
    await assert.rejects(client(body).generate(request), {
      code, usage: body.usageMetadata ? { totalTokens: body.usageMetadata.totalTokenCount } : null,
    });
  }
});

test('Zeitlimit bricht Fetch und das Lesen des Antwortkörpers ab', async () => {
  for (const bodyStarted of [false, true]) {
    const ai = createAiClient({ ...env, AI_TIMEOUT_MS: '20' }, {
      fetch: async (_url, { signal }) => {
        const pending = new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        });
        return bodyStarted ? { ok: true, json: () => pending } : pending;
      },
    });
    await assert.rejects(ai.generate({ text: 'Hallo' }), { code: 'timeout' });
  }
});

test('Aufrufer kann eine Anfrage abbrechen', async () => {
  const controller = new AbortController();
  const ai = createAiClient(env, {
    fetch: async (_url, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }),
  });
  const pending = ai.generate({ text: 'Hallo', signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { code: 'aborted' });
});

test('ungültige Konfiguration und Eingaben lösen keinen Anbieteraufruf aus', async () => {
  let calls = 0;
  const options = { fetch: async () => { calls++; } };
  for (const badEnv of [{ GEMINI_MODEL: 'abc/def' }, { AI_TIMEOUT_MS: '0' }]) {
    assert.throws(() => createAiClient({ ...env, ...badEnv }, options), { code: 'configuration' });
  }
  const ai = createAiClient(env, options);
  for (const request of [
    { text: ' ' },
    { text: 'Hallo', images: [{ mimeType: 'image/svg+xml', data: 'AAAA' }] },
    { text: 'Hallo', images: [{ mimeType: 'image/png', data: 'data:image/png;base64,AAAA' }] },
    { text: 'Hallo', maxOutputTokens: 0 },
    { text: 'Hallo', stopSequences: [''] },
    { text: 'Hallo', schema: [] },
  ]) await assert.rejects(ai.generate(request), { code: 'invalid_request' });
  assert.equal(calls, 0);
});
