import { test, expect, button, records, prompt, addSubject, openSubject, addMaterial, materialForm, useNoteList } from './support.mjs';

test('LB-01 hierarchy, rename and cascade preserve the note body', async ({ page }) => {
  await page.goto('/');
  await addSubject(page);
  await addMaterial(page);
  await button(page, 'Notiz anlegen').click();
  await button(page, 'Got it').click();
  await page.getByRole('textbox', { name: 'Note title' }).fill('Brüche');
  await button(page, 'Back to library').click();
  await openSubject(page);
  await expect(button(page, 'Open Brüche')).toBeVisible();

  await addSubject(page, '2027/28', 'Mathematik');
  await expect(button(page, 'Open Brüche')).toHaveCount(0);
  await button(page, 'Optionen für Fach').click();
  await button(page, 'Umbenennen').click();
  await prompt(page, 'Fach umbenennen', 'Algebra', 'Speichern');
  await expect(page.getByRole('heading', { name: 'Algebra Optionen für Fach' })).toBeVisible();

  await page.reload();
  await openSubject(page);
  await expect(button(page, 'Open Brüche')).toBeVisible();
  const entries = await records(page, 'subjects');
  const math = entries.find((entry) => entry.name === 'Mathematik');
  const year = entries.find((entry) => entry.name === '2026/27');
  expect(math.learningArea.parentId, 'Fach gehört zum ersten Schuljahr').toBe(year.id);
  const [note] = await records(page, 'notes');
  expect(note.subjectId, 'Notiz ist dem gewählten Fach zugeordnet').toBe(math.id);
  const [body] = await records(page, 'bodies');

  await button(page.getByRole('navigation'), 'Lernbereiche').click();
  const removeYear = async (choice) => {
    await button(page, 'Optionen für 2026/27').click();
    await button(page, 'Löschen').click();
    await button(page.getByRole('dialog'), choice).click();
  };
  await removeYear('Abbrechen');
  await expect(button(page, '2026/27')).toBeVisible();
  expect(await records(page, 'subjects')).toEqual(entries);
  await removeYear('Löschen');
  await expect(button(page, '2026/27')).toHaveCount(0);
  expect((await records(page, 'subjects')).map((entry) => entry.name).sort()).toEqual(['2027/28', 'Algebra']);
  expect((await records(page, 'notes'))[0].subjectId, 'Notiz wird beim Löschen nur aus dem Fach entfernt').toBeNull();
  expect(await records(page, 'bodies')).toEqual([body]);
  await page.reload();
  await openSubject(page, '2027/28', 'Algebra');
  await expect(button(page, 'Open Brüche')).toHaveCount(0);
});

test('LM-01 material validation, editing and deletion', async ({ page }) => {
  await page.goto('/');
  await addSubject(page);
  await button(page, 'Lernmaterial anlegen').click();
  const form = await materialForm(page, '   ');
  await button(form, 'Anlegen').click();
  await expect(form).toBeVisible();
  expect(await records(page, 'subjects')).toHaveLength(2);
  await button(form, 'Abbrechen').click();

  const card = await addMaterial(page);
  await button(card, 'Optionen für Kapitel').click();
  await button(page, 'Bearbeiten').click();
  const edit = await materialForm(page, ' Zusammenfassung ', 'Speichern');
  await edit.getByLabel('Kategorie').selectOption({ label: 'Hefteintrag' });
  await button(edit, 'Speichern').click();
  await expect(page.getByRole('listitem', { name: 'Zusammenfassung' })).toContainText('Hefteintrag');
  await page.reload();
  await openSubject(page);
  const saved = (await records(page, 'subjects')).find((entry) => entry.name === 'Zusammenfassung');
  expect(saved?.learningArea.category, 'Kategorie des bearbeiteten Lernmaterials').toBe('Hefteintrag');
  await button(page, 'Optionen für Zusammenfassung').click();
  await button(page, 'Löschen').click();
  await button(page.getByRole('dialog'), 'Löschen').click();
  await expect(page.getByRole('listitem', { name: 'Zusammenfassung' })).toHaveCount(0);
  expect(await records(page, 'subjects')).toHaveLength(2);
  expect(await records(page, 'tombstones')).toEqual(expect.arrayContaining([
    expect.objectContaining({ itemId: saved.id }),
  ]));
});

test('TAG-01 shared tags, duplicate rejection and removal', async ({ page, hasTouch }) => {
  await page.goto('/');
  await addSubject(page);
  await button(page, 'Lernmaterial anlegen').click();
  const form = await materialForm(page, 'Kapitel');
  for (const name of ['Prüfung', 'prüfung', 'Übung']) {
    await form.getByLabel('Neuer Tag').fill(name);
    await button(form, 'Hinzufügen').click();
  }
  await button(form, 'Anlegen').click();
  await expect(page.getByRole('listitem', { name: 'Kapitel' })).toContainText('Prüfung');
  await button(page, 'Notiz anlegen').click();
  await button(page, 'Got it').click();
  await page.getByRole('textbox', { name: 'Note title' }).fill('Testnotiz');
  await button(page, 'Back to library').click();
  await openSubject(page);
  if (hasTouch) await useNoteList(page);
  await button(page, 'Note options').click();
  await button(page, 'Tags bearbeiten').click();
  const tags = page.getByRole('dialog', { name: 'Tags bearbeiten' });
  await tags.getByLabel('Vorhandenen Tag auswählen').selectOption({ label: 'Prüfung' });
  await button(tags, 'Speichern').click();
  await expect(page.locator('[data-note]').getByRole('list', { name: 'Tags' })).toContainText('Prüfung');
  const catalog = await records(page, 'tags');
  const exam = catalog.find((tag) => tag.name === 'Prüfung');
  expect(catalog.map((tag) => tag.name).sort()).toEqual(['Prüfung', 'Übung']);
  expect((await records(page, 'notes'))[0].tagIds).toEqual([exam.id]);

  await button(page.getByRole('navigation'), 'Tags').click();
  const rename = async (name) => {
    await button(page, 'Optionen für Prüfung').click();
    await button(page, 'Umbenennen').click();
    await prompt(page, 'Tag umbenennen', name, 'Speichern');
  };
  await rename('übung');
  await expect(page.getByText(/bereits vorhanden/)).toBeVisible();
  await rename('Klausur');
  await expect(button(page, 'Optionen für Klausur')).toBeVisible();
  await page.reload();
  await openSubject(page);
  await expect(page.getByRole('listitem', { name: 'Kapitel' })).toContainText('Klausur');
  await expect(page.locator('[data-note]').getByRole('list', { name: 'Tags' })).toContainText('Klausur');

  await button(page.getByRole('navigation'), 'Tags').click();
  await button(page, 'Optionen für Klausur').click();
  await button(page, 'Löschen').click();
  await button(page.getByRole('dialog'), 'Löschen').click();
  await expect(button(page, 'Optionen für Klausur')).toHaveCount(0);
  expect((await records(page, 'tags')).find((tag) => tag.id === exam.id)?.deleted).toBe(true);
  await openSubject(page);
  await expect(page.getByText('Klausur', { exact: true })).toHaveCount(0);
});
