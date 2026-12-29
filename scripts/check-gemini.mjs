import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { AiError } from '../server/ai/error.mjs';
import { createAiClient } from '../server/ai/index.mjs';

// Two synthetic 32 × 32 PNGs, solid red and solid blue.
const images = [
  'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAJ0lEQVR42u3NsQkAAAjAsP7/tF7hIASyp6lTCQQCgUAgEAgEgi/BAjLD/C5w/SM9AAAAAElFTkSuQmCC',
  'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAJklEQVR42u3NsQkAAAjAsP7/tF7hIASyp5pjAoFAIBAIBAKB4EmwOkv8Lom8x/sAAAAASUVORK5CYII=',
].map(data => ({ mimeType: 'image/png', data }));

function report(label, { model, usage }) {
  console.log(`${label} erfolgreich (${model}). Token: ${usage ? JSON.stringify(usage) : 'keine Angaben'}`);
}

try {
  const localVars = await readFile(new URL('../.dev.vars', import.meta.url), 'utf8');
  const ai = createAiClient(parseEnv(localVars));

  const text = await ai.generate({ text: 'Antworte ausschließlich mit OK.', maxOutputTokens: 1024 });
  if (text.text.trim().replace(/[.]$/, '') !== 'OK') {
    throw new AiError('check_failed', 'Die Textanfrage lieferte nicht das erwartete „OK“.');
  }
  report('Textanfrage', text);

  const vision = await ai.generate({
    text: 'Gib für das erste und das zweite Bild jeweils die dominante Farbe an. Verwende englische Farbnamen in Kleinbuchstaben.',
    images,
    maxOutputTokens: 1024,
    schema: {
      type: 'object',
      properties: { first: { type: 'string' }, second: { type: 'string' } },
      required: ['first', 'second'],
    },
  });
  if (vision.data?.first !== 'red' || vision.data?.second !== 'blue') {
    throw new AiError('check_failed', 'Die Bildanfrage erkannte die erwartete Reihenfolge Rot, Blau nicht.');
  }
  report('Bildanfrage mit JSON-Schema', vision);
} catch (error) {
  if (error instanceof AiError) {
    console.error(error.message);
  } else {
    console.error('Verbindungstest konnte nicht gestartet werden. Prüfe, ob .dev.vars im Projektordner vorhanden und lesbar ist.');
  }
  process.exitCode = 1;
}
