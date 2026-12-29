import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import { test, expect, button, records, quickNote, addSubject, addMaterial, openSubject, imageFiles, upload } from './support.mjs';

async function backupSettings(page) {
  await button(page.getByRole('navigation'), 'Settings').click();
  const dialog = page.getByRole('dialog');
  await button(dialog, 'Backup & data').click();
  return dialog;
}

test('BACK-01 download and restore notes, hierarchy and assets in a clean session', async ({ page, newSession }) => {
  await page.goto('/');
  await quickNote(page, 'Sicherung', 'Wichtiger Inhalt');
  await addSubject(page);
  const card = await addMaterial(page);
  await upload(page, button(card, 'Bilder und PDFs hinzufügen'), (await imageFiles(page)).slice(0, 1));
  await expect(button(card, 'Bild 1 öffnen')).toBeVisible();

  const settings = await backupSettings(page);
  const [download] = await Promise.all([
    page.waitForEvent('download'), button(settings, 'Export backup').click(),
  ]);
  const payload = await readFile(await download.path());
  const data = JSON.parse(payload);
  expect(data.format).toBe('inknote-backup');
  expect(data.subjects).toHaveLength(3);
  const [id] = data.subjects.find((entry) => entry.name === 'Kapitel').learningArea.imageIds;
  expect(typeof data.assets[id], 'Bilddatei ist im Backup enthalten').toBe('string');
  expect(data.assets[id]).toMatch(/^data:image\/jpeg;base64,/);
  expect(data.notes[0].body.quick.text).toBe('Wichtiger Inhalt');

  const restored = await newSession();
  try {
    const target = await restored.newPage();
    await target.goto('/');
    const dialog = await backupSettings(target);
    expect(await records(target, 'subjects')).toEqual([]);
    await upload(target, button(dialog, 'Import backup'), {
      name: 'fremd.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"unbekannt"}'),
    });
    await expect(target.getByText('fremd.json: Not an Inknote file')).toBeVisible();
    expect(await records(target, 'notes')).toEqual([]);
    await upload(target, button(dialog, 'Import backup'), {
      name: download.suggestedFilename(), mimeType: 'application/json', buffer: payload,
    });
    await expect(target.getByText('Imported 1 note')).toBeVisible();
    await button(dialog, 'Close').click();
    await target.reload();
    await openSubject(target);
    const restoredCard = target.getByRole('listitem', { name: 'Kapitel' });
    await expect(restoredCard.locator('.material-image-card img')).toHaveJSProperty('naturalWidth', 64);
    const hierarchy = (entries) => entries.map(({ id, name, learningArea }) => ({ id, name, learningArea }));
    expect(hierarchy(await records(target, 'subjects')), 'Alle Lernbereiche werden wiederhergestellt')
      .toEqual(expect.arrayContaining(hierarchy(data.subjects)));
    expect((await records(target, 'bodies'))[0].quick.text).toBe('Wichtiger Inhalt');
  } finally {
    await restored.close();
  }
});

test('OFF-01 service worker reload and editing without a network', async ({ page, baseURL }) => {
  // Interrupt the origin outside the browser so that navigation still reaches the service worker.
  let offline = false;
  const proxy = createServer((incoming, response) => {
    if (offline) {
      incoming.socket.destroy();
      return;
    }
    const upstream = request(new URL(incoming.url, baseURL), (result) => {
      response.writeHead(result.statusCode, result.headers);
      result.pipe(response);
    });
    upstream.on('error', () => response.destroy());
    upstream.end();
  }).listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  try {
    await page.goto(`http://127.0.0.1:${proxy.address().port}/`);
    await quickNote(page, 'Offline-Test', 'Online erfasst');
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    offline = true;
    await expect(page.evaluate(() => fetch('/api/config')), 'Die lokale API ist nicht mehr erreichbar').rejects.toThrow();
    await expect(page.reload(), 'Offline-Neuladen aus dem Service-Worker-Cache').resolves.toBeTruthy();
    await button(page, 'Open Offline-Test').click();
    const text = page.getByRole('textbox', { name: 'Note', exact: true });
    await expect(text).toHaveValue('Online erfasst');
    await text.fill('Offline geändert');
    await button(page, 'Back to library').click();
    await expect(button(page, 'Open Offline-Test')).toBeVisible();
    await page.reload();
    await button(page, 'Open Offline-Test').click();
    await expect(text).toHaveValue('Offline geändert');
    expect((await records(page, 'bodies'))[0].quick.text).toBe('Offline geändert');
  } finally {
    const closed = once(proxy, 'close');
    proxy.close();
    proxy.closeAllConnections();
    await closed;
  }
});

async function authenticate(page, email, password, signup = false) {
  await button(page, 'Sign in / Create account').click();
  const dialog = page.getByRole('dialog');
  const action = signup ? 'Create account' : 'Sign in';
  if (signup) await button(dialog.locator('.auth-tabs'), action).click();
  await dialog.getByPlaceholder('Email address').fill(email);
  await dialog.getByPlaceholder(signup ? 'Choose a password (8+ characters)' : 'Password', { exact: true }).fill(password);
  await button(dialog, action).and(dialog.locator('.auth > .primary')).click();
  await expect(dialog.getByText(email, { exact: true }).first()).toBeVisible();
  await button(dialog, 'Close').click();
}

async function sync(page) {
  await button(page.getByRole('navigation'), 'Sync now').click();
  await expect(page.getByRole('navigation').getByText(/^Synced ·/)).toBeVisible();
}

test('SYNC-01 same-account sessions exchange notes, assets and deletions', async ({ page, newSession }) => {
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'inknote-e2e-example';
  await page.goto('/');
  await authenticate(page, email, password, true);
  await quickNote(page, 'Synchronisiert', 'Von Gerät A');
  await addSubject(page);
  const card = await addMaterial(page);
  await upload(page, button(card, 'Bilder und PDFs hinzufügen'), (await imageFiles(page)).slice(1, 2));
  await expect(button(card, 'Bild 1 öffnen')).toBeVisible();
  await sync(page);

  const other = await newSession();
  try {
    const second = await other.newPage();
    await second.goto('/');
    await authenticate(second, email, password);
    await sync(second);
    await expect(button(second, 'Open Synchronisiert')).toBeVisible();
    await button(second, 'Open Synchronisiert').click();
    const text = second.getByRole('textbox', { name: 'Note', exact: true });
    await expect(text).toHaveValue('Von Gerät A');
    await text.fill('Von Gerät B');
    await button(second, 'Back to library').click();
    await openSubject(second);
    await expect(second.getByRole('listitem', { name: 'Kapitel' }).locator('.material-image-card img'))
      .toHaveJSProperty('naturalWidth', 96);
    await button(second, 'Optionen für Kapitel').click();
    await button(second, 'Löschen').click();
    await button(second.getByRole('dialog'), 'Löschen').click();
    await expect(second.getByRole('listitem', { name: 'Kapitel' })).toHaveCount(0);
    await sync(second);
    await sync(page);
    await expect(card).toHaveCount(0);
    await button(page.getByRole('navigation'), 'Home').click();
    await button(page, 'Open Synchronisiert').click();
    await expect(page.getByRole('textbox', { name: 'Note', exact: true })).toHaveValue('Von Gerät B');
  } finally {
    await other.close();
  }
});
