import { test, expect, button, records, upload, addSubject, addMaterial, openSubject, imageFiles } from './support.mjs';
import { cameraDialog, mockCamera, cameraPage, imageColor } from './camera-support.mjs';

async function setup(page, browserName, camera) {
  await mockCamera(page, browserName, camera);
  await page.goto('/');
  await addSubject(page);
  return addMaterial(page);
}

async function storedMaterial(page) {
  return (await records(page, 'subjects')).find((entry) => entry.learningArea.kind === 'material');
}

async function assetIds(page) {
  return (await records(page, 'assets')).map(({ id }) => id);
}

const cameraLabel = 'Kamera öffnen';

test('CAM-01 review, retake and append two pages to the existing gallery', async ({ page, browserName, hasTouch }) => {
  const card = await setup(page, browserName);
  const act = (target) => hasTouch ? target.tap() : target.click();
  const camera = button(card, cameraLabel);
  await expect(camera, 'Kamera ist direkt am Lernmaterial verfügbar').toBeVisible();
  await upload(page, button(card, 'Bilder und PDFs hinzufügen'), (await imageFiles(page)).slice(0, 1));
  await expect(button(card, 'Bild 1 öffnen')).toBeVisible();
  const before = await storedMaterial(page);
  await act(camera);
  const dialog = cameraDialog(page);
  const finish = button(dialog, 'Bilder übernehmen');
  await expect(finish).toBeDisabled();
  const first = await cameraPage(page, 'red', act);
  expect(await imageColor(first)).toBe('red');
  await act(button(dialog, 'Erneut aufnehmen'));
  await expect(first).toBeHidden();
  await expect(finish).toBeDisabled();
  const replacement = await cameraPage(page, 'green', act);
  expect(await imageColor(replacement)).toBe('green');
  await act(button(dialog, 'Seite bestätigen'));
  await expect(dialog.getByText('1 Seite bestätigt')).toBeVisible();
  await cameraPage(page, 'blue', act);
  await expect(finish).toBeDisabled();
  await act(button(dialog, 'Seite bestätigen'));
  await expect(dialog.getByText('2 Seiten bestätigt')).toBeVisible();
  expect(await storedMaterial(page), 'Bestätigte Seiten bleiben bis zur Übernahme im Entwurf').toEqual(before);
  expect(await assetIds(page)).toEqual(before.learningArea.imageIds);
  expect(await page.evaluate(() => window.testCamera.constraints)).toMatchObject({
    audio: false, video: { facingMode: { ideal: 'environment' } },
  });
  await act(finish);
  await expect(dialog).toBeHidden();
  await expect(camera).toBeFocused();
  expect(await page.evaluate(() => window.testCamera.streams[0].getVideoTracks()[0].readyState)).toBe('ended');
  await expect(button(card, 'Bild 3 öffnen')).toBeVisible();
  const saved = (await storedMaterial(page)).learningArea.imageIds;
  expect(saved).toHaveLength(3);
  expect(saved[0]).toBe(before.learningArea.imageIds[0]);
  expect(await assetIds(page)).toEqual(expect.arrayContaining(saved));
  expect(await assetIds(page)).toHaveLength(3);

  await page.reload();
  await openSubject(page);
  await act(button(card, 'Bild 2 öffnen'));
  const gallery = page.getByRole('dialog', { name: 'Bildansicht: Kapitel' });
  const image = (index) => gallery.getByRole('img', { name: 'Bild ' + index });
  await expect(image(2)).toHaveJSProperty('naturalWidth', 120);
  expect(await imageColor(image(2)), 'Nur die Ersatzaufnahme erscheint vor der letzten Seite').toBe('green');
  await act(button(gallery, 'Vergrößern'));
  await expect(button(gallery, 'Einpassen')).toHaveAttribute('aria-pressed', 'true');
  await act(button(gallery, 'Nächstes Bild'));
  await expect(image(3)).toHaveJSProperty('naturalWidth', 120);
  expect(await imageColor(image(3))).toBe('blue');
  await act(button(gallery, 'Bildansicht schließen'));

  await button(card, 'Bild 3 verschieben').press('ArrowLeft');
  await expect.poll(async () => (await storedMaterial(page)).learningArea.imageIds).toEqual([saved[0], saved[2], saved[1]]);
  await act(button(card, 'Optionen für Kapitel'));
  await act(button(page, 'Bilder auswählen'));
  await act(button(card, 'Bild 2 auswählen'));
  await act(button(card, 'Ausgewählte Bilder löschen'));
  await act(button(card, 'Löschen'));
  await expect.poll(async () => (await storedMaterial(page)).learningArea.imageIds).toEqual([saved[0], saved[1]]);
  await page.reload();
  await openSubject(page);
  await expect(button(card, 'Bild 2 öffnen')).toBeVisible();
  expect((await storedMaterial(page)).learningArea.imageIds).toEqual([saved[0], saved[1]]);
});

test('CAM-02 cancelling drafts leaves the material and assets unchanged', async ({ page, browserName }) => {
  const card = await setup(page, browserName);
  await upload(page, button(card, 'Bilder und PDFs hinzufügen'), (await imageFiles(page)).slice(0, 1));
  await expect(button(card, 'Bild 1 öffnen')).toBeVisible();
  const original = await storedMaterial(page);
  const assets = await assetIds(page);
  const camera = button(card, cameraLabel);
  await camera.click();
  await cameraPage(page, 'red');
  const dialog = cameraDialog(page);
  await button(dialog, 'Seite bestätigen').click();
  await cameraPage(page, 'blue');
  await button(dialog, 'Abbrechen').click();
  await expect(dialog).toBeHidden();
  await expect(camera).toBeEnabled();
  expect(await storedMaterial(page), 'Abbruch speichert auch bestätigte Entwürfe nicht').toEqual(original);
  expect(await assetIds(page)).toEqual(assets);
  expect(await page.evaluate(() => window.testCamera.streams[0].getVideoTracks()[0].readyState)).toBe('ended');

  await camera.click();
  await expect(dialog.getByText('0 Seiten bestätigt')).toBeVisible();
  await expect(button(dialog, 'Bilder übernehmen')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.reload();
  await openSubject(page);
  await expect(button(card, 'Bild 1 öffnen')).toBeVisible();
  await expect(button(card, 'Bild 2 öffnen')).toHaveCount(0);
  expect(await storedMaterial(page)).toEqual(original);
  expect(await assetIds(page)).toEqual(assets);
});

for (const [id, error, message] of [
  ['CAM-03', 'NotAllowedError', 'Kamerazugriff verweigert'],
  ['CAM-04', 'NotFoundError', 'Keine Kamera gefunden'],
]) {
  test(id + ' explains ' + error + ' and preserves the material', async ({ page, browserName }) => {
    const card = await setup(page, browserName, { error });
    const original = await storedMaterial(page);
    await button(card, cameraLabel).click();
    const dialog = cameraDialog(page);
    await expect(dialog.getByRole('status').filter({ hasText: message })).toBeVisible();
    await expect(button(dialog, 'Foto aufnehmen')).toBeDisabled();
    await expect(button(dialog, 'Bilder übernehmen')).toBeDisabled();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'), button(dialog, 'Gerätekamera öffnen').click(),
    ]);
    expect(await chooser.element().getAttribute('capture'), 'Die native Fotoauswahl fordert die rückseitige Kamera an')
      .toBe('environment');
    await chooser.element().dispatchEvent('cancel');
    await expect(button(dialog, 'Gerätekamera öffnen')).toBeEnabled();
    await expect(dialog.getByText('0 Seiten bestätigt')).toBeVisible();
    await button(dialog, 'Abbrechen').click();
    await expect(dialog).toBeHidden();
    expect(await storedMaterial(page)).toEqual(original);
    expect(await assetIds(page)).toEqual([]);

    if (error === 'NotFoundError') {
      await button(card, cameraLabel).click();
      await upload(page, button(dialog, 'Gerätekamera öffnen'), (await imageFiles(page)).slice(0, 1));
      await expect(dialog.getByRole('img', { name: 'Vorschau der Aufnahme' })).toHaveJSProperty('naturalWidth', 64);
      await button(dialog, 'Seite bestätigen').click();
      await button(dialog, 'Bilder übernehmen').click();
      await expect(card.locator('.material-image-card img')).toHaveJSProperty('naturalWidth', 64);
    }
  });
}

test('CAM-05 closing a pending permission request releases a late stream', async ({ page, browserName }) => {
  const card = await setup(page, browserName, { wait: true });
  const camera = button(card, cameraLabel);
  await camera.click();
  const dialog = cameraDialog(page);
  await expect(dialog.getByText('Kamera wird geöffnet …')).toBeVisible();
  await button(dialog, 'Abbrechen').click();
  await expect(dialog).toBeHidden();
  await expect(camera).toBeFocused();
  await page.evaluate(() => window.testCamera.grant());
  await expect.poll(() => page.evaluate(() => window.testCamera.streams[0]?.getVideoTracks()[0].readyState),
    { message: 'Ein verspätet gelieferter Kamerastream wird beendet' }).toBe('ended');
  expect((await storedMaterial(page)).learningArea.imageIds ?? []).toEqual([]);
  expect(await assetIds(page)).toEqual([]);
});
