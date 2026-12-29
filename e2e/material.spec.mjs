import { test, expect, button, records, upload, addSubject, addMaterial, openSubject, imageFiles, pdfFile } from './support.mjs';

async function imageIds(page) {
  const materials = (await records(page, 'subjects')).filter((entry) => entry.learningArea.kind === 'material');
  expect(materials).toHaveLength(1);
  return materials[0].learningArea.imageIds ?? [];
}

function thumbnails(card) {
  return card.locator('.material-image-card img');
}

async function widths(card, expected) {
  await expect(thumbnails(card)).toHaveCount(expected.length);
  await expect.poll(() => thumbnails(card).evaluateAll((images) =>
    images.map((img) => img.naturalWidth)), { message: 'Breite und Reihenfolge der geladenen Vorschaubilder' }).toEqual(expected);
}

async function drag(page, source, target, { cancel = false } = {}) {
  await source.scrollIntoViewIfNeeded();
  const from = await source.boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 - 12, from.y + from.height / 2);
  await expect(page.locator('.material-image-trash')).toBeVisible();
  const to = await target.boundingBox();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2);
  if (cancel) await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('.material-image-trash')).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await addSubject(page);
  await addMaterial(page);
});

test('IMG-01 image import, gallery, navigation and zoom', async ({ page, hasTouch }) => {
  const card = page.getByRole('listitem', { name: 'Kapitel' });
  const files = await imageFiles(page);
  files.push({ name: 'defekt.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
  await upload(page, button(card, 'Bilder und PDFs hinzufügen'), files);
  await expect(card.getByText('Import fehlgeschlagen: defekt.png')).toBeVisible();
  await widths(card, [64, 96, 128]);
  const ids = await imageIds(page);
  expect(ids).toHaveLength(3);
  expect((await records(page, 'assets')).map((asset) => asset.id)).toEqual(expect.arrayContaining(ids));

  await page.reload();
  await openSubject(page);
  await widths(card, [64, 96, 128]);
  const open = button(card, 'Bild 1 öffnen');
  if (hasTouch) await open.tap();
  else await open.click();
  const preview = page.getByRole('dialog', { name: 'Bildansicht: Kapitel' });
  await expect(button(preview, 'Vorheriges Bild')).toBeDisabled();
  await expect(preview.getByRole('img', { name: 'Bild 1' })).toHaveJSProperty('naturalWidth', 64);
  if (hasTouch) await button(preview, 'Vergrößern').tap();
  else await button(preview, 'Vergrößern').click();
  await expect(preview.locator('.material-image-viewport')).toHaveClass(/enlarged/);
  await button(preview, 'Nächstes Bild').click();
  await expect(preview.getByText('2 von 3')).toBeVisible();
  await expect(button(preview, 'Vergrößern')).toHaveAttribute('aria-pressed', 'false');
  await button(preview, 'Nächstes Bild').press('ArrowRight');
  await expect(preview.getByRole('img', { name: 'Bild 3' })).toHaveJSProperty('naturalWidth', 128);
  await expect(button(preview, 'Nächstes Bild')).toBeDisabled();
  await button(preview, 'Bildansicht schließen').click();
  await expect(open).toBeFocused();
  expect(await imageIds(page)).toEqual(ids);
});

test('IMG-02 multi-selection, cancellation and contextual image deletion', async ({ page }) => {
  const card = page.getByRole('listitem', { name: 'Kapitel' });
  await upload(page, button(card, 'Bilder und PDFs hinzufügen'), await imageFiles(page));
  await widths(card, [64, 96, 128]);
  const ids = await imageIds(page);
  await button(card, 'Optionen für Kapitel').click();
  await button(page, 'Bilder auswählen').click();
  const remove = button(card, 'Ausgewählte Bilder löschen');
  await expect(remove).toBeDisabled();
  await button(card, 'Alle auswählen').click();
  await expect(card.getByText('3 ausgewählt')).toBeVisible();
  await button(card, 'Auswahl aufheben').click();
  await expect(remove).toBeDisabled();
  for (const index of [1, 3]) {
    const pick = button(card, `Bild ${index} auswählen`);
    await pick.click();
    await expect(pick).toHaveAttribute('aria-pressed', 'true');
  }
  await remove.click();
  await expect(card.getByText('2 Bilder löschen?')).toBeVisible();
  await button(card, 'Abbrechen').click();
  expect(await imageIds(page)).toEqual(ids);
  await remove.click();
  await button(card, 'Löschen').click();
  await expect.poll(() => imageIds(page), { message: 'Nur das nicht ausgewählte Bild bleibt gespeichert' })
    .toEqual([ids[1]]);
  await widths(card, [96]);
  await page.reload();
  await openSubject(page);
  await widths(card, [96]);
  expect(await imageIds(page)).toEqual([ids[1]]);
});

test('IMG-03 drop files, reorder and drop in the trash', async ({ page, hasTouch }) => {
  const card = page.getByRole('listitem', { name: 'Kapitel' });
  const files = await imageFiles(page);
  const transfer = await page.evaluateHandle((entries) => {
    const data = new DataTransfer();
    for (const file of entries) data.items.add(new File([new Uint8Array(file.bytes)], file.name, { type: file.mimeType }));
    return data;
  }, files.map(({ name, mimeType, buffer }) => ({ name, mimeType, bytes: [...buffer] })));
  await card.dispatchEvent('dragenter', { dataTransfer: transfer });
  await card.dispatchEvent('dragover', { dataTransfer: transfer });
  await card.dispatchEvent('drop', { dataTransfer: transfer });
  await transfer.dispose();
  await widths(card, [64, 96, 128]);
  const ids = await imageIds(page);
  const firstGrip = button(card, 'Bild 1 verschieben');
  const secondImage = button(card, 'Bild 2 öffnen');
  await firstGrip.press('ArrowLeft');
  expect(await imageIds(page)).toEqual(ids);
  if (hasTouch) {
    await firstGrip.press('ArrowRight');
  } else {
    await drag(page, firstGrip, secondImage, { cancel: true });
    expect(await imageIds(page)).toEqual(ids);
    await drag(page, firstGrip, secondImage);
  }
  await widths(card, [96, 64, 128]);
  expect(await imageIds(page), 'Bildreihenfolge ist gespeichert').toEqual([ids[1], ids[0], ids[2]]);
  await drag(page, button(card, 'Bild 2 verschieben'), card.locator('.material-image-trash'));
  await widths(card, [96, 128]);
  await page.reload();
  await openSubject(page);
  await widths(card, [96, 128]);
  expect(await imageIds(page)).toEqual([ids[1], ids[2]]);
});

test('PDF-01 validate, cancel and persist only the selected pages', async ({ page }) => {
  const card = page.getByRole('listitem', { name: 'Kapitel' });
  const add = button(card, 'Bilder und PDFs hinzufügen');
  const picker = page.getByRole('dialog', { name: 'PDF-Seiten auswählen' });
  await upload(page, add, { name: 'defekt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('broken') });
  await expect(card.getByText('Import fehlgeschlagen: defekt.pdf')).toBeVisible();
  expect(await imageIds(page)).toEqual([]);
  await upload(page, add, pdfFile());
  await expect(picker.getByText('3 von 3 ausgewählt')).toBeVisible();
  await button(picker, 'Auswahl aufheben').click();
  await expect(button(picker, 'Importieren')).toBeDisabled();
  await button(picker, 'Alle auswählen').click();
  await expect(picker.getByText('3 von 3 ausgewählt')).toBeVisible();
  await button(picker, 'Abbrechen').click();
  await expect(picker).toBeHidden();
  await expect(add).toBeEnabled();
  expect(await imageIds(page)).toEqual([]);

  await upload(page, add, pdfFile());
  await picker.getByRole('checkbox', { name: 'Seite 2' }).uncheck();
  await expect(picker.getByText('2 von 3 ausgewählt')).toBeVisible();
  await button(picker, 'Importieren').click();
  await expect(thumbnails(card)).toHaveCount(2);
  await page.reload();
  await openSubject(page);
  const ratios = () => thumbnails(card).evaluateAll((images) =>
    images.map((img) => img.naturalWidth / img.naturalHeight));
  await expect.poll(ratios, { message: 'Nur PDF-Seite 1 und 3 sind in Dokumentreihenfolge gespeichert' }).toEqual([1, 2]);
  expect(await imageIds(page)).toHaveLength(2);
});
