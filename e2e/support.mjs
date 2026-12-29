import { expect, test as base } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export { expect };

async function blockRemoteFonts(context) {
  await context.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort());
}

export const test = base.extend({
  newSession: async ({ browser, browserName, playwright, baseURL, headless, launchOptions }, use, testInfo) => {
    const contexts = [];
    const profiles = [];
    const { viewport, screen, userAgent, deviceScaleFactor, isMobile, hasTouch } = testInfo.project.use;
    async function newSession() {
      if (browserName !== 'webkit') {
        const context = await browser.newContext();
        contexts.push(context);
        await blockRemoteFonts(context);
        return context;
      }

      // Ephemeral WebKit contexts may reject native IndexedDB writes containing Blobs.
      const profile = await mkdtemp(join(tmpdir(), 'inknote-webkit-'));
      profiles.push(profile);
      const context = await playwright.webkit.launchPersistentContext(profile, {
        ...launchOptions, headless, baseURL, viewport, screen, userAgent, deviceScaleFactor, isMobile, hasTouch,
      });
      contexts.push(context);
      await blockRemoteFonts(context);
      return context;
    }
    try {
      await use(newSession);
    } finally {
      try {
        await Promise.all(contexts.map((context) => context.close()));
      } finally {
        await Promise.all(profiles.map((profile) => rm(profile, { recursive: true, force: true })));
      }
    }
  },

  context: async ({ context, browserName, newSession }, use) => {
    const session = browserName === 'webkit' ? await newSession() : context;
    if (browserName !== 'webkit') await blockRemoteFonts(session);
    await use(session);
  },
});

export function button(root, name) {
  return root.getByRole('button', { name, exact: true });
}

export async function useNoteList(page) {
  await button(page, 'More').click();
  await button(page, 'List view').click();
}

export async function upload(page, trigger, files) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), trigger.click()]);
  await chooser.setFiles(files);
}

export async function records(page, store) {
  return page.evaluate(async (name) => {
    const { db } = await import('/js/db.js');
    return db.all(name);
  }, store);
}

export async function prompt(page, label, value, action) {
  const dialog = page.getByRole('dialog', { name: label });
  const field = dialog.getByRole('textbox');
  await expect(field).toBeFocused();
  await field.fill(value);
  await button(dialog, action).click();
  await expect(dialog).toBeHidden();
}

export async function openSubject(page, year = '2026/27', subject = 'Mathematik') {
  await button(page.getByRole('navigation'), 'Lernbereiche').click();
  const yearButton = button(page, year);
  if (await yearButton.getAttribute('aria-expanded') === 'false') await yearButton.click();
  await page.locator('li').filter({ has: yearButton }).getByRole('button', { name: new RegExp('^' + subject + '\\b') }).click();
  await expect(page.getByRole('heading', { name: subject + ' Optionen für Fach', exact: true })).toBeVisible();
}

export async function addSubject(page, year = '2026/27', subject = 'Mathematik') {
  await button(page.getByRole('navigation'), 'Lernbereiche').click();
  await button(page, 'Schuljahr anlegen').click();
  await prompt(page, 'Schuljahr anlegen', year, 'Anlegen');
  await button(page, 'Optionen für ' + year).click();
  await button(page, 'Fach anlegen').click();
  await prompt(page, 'Fach anlegen', subject, 'Anlegen');
  await openSubject(page, year, subject);
}

export async function materialForm(page, title, action = 'Anlegen') {
  const dialog = page.getByRole('dialog', { name: 'Lernmaterial ' + (action === 'Anlegen' ? 'anlegen' : 'bearbeiten') });
  const field = dialog.getByLabel('Titel');
  await expect(field).toBeFocused();
  await field.fill(title);
  return dialog;
}

export async function addMaterial(page, title = 'Kapitel') {
  await button(page, 'Lernmaterial anlegen').click();
  const form = await materialForm(page, title);
  await button(form, 'Anlegen').click();
  const card = page.getByRole('listitem', { name: title });
  await expect(card).toBeVisible();
  return card;
}

export async function quickNote(page, title, content) {
  await button(page, 'Quick note').click();
  const text = page.getByRole('textbox', { name: 'Note', exact: true });
  await expect(text).toBeFocused();
  await text.fill(content);
  await page.getByRole('textbox', { name: 'Title' }).fill(title);
  await button(page, 'Back to library').click();
  await expect(button(page, 'Open ' + title)).toBeVisible();
}

export async function imageFiles(page) {
  // Unterschiedliche Abmessungen erlauben eine fachliche Prüfung der Reihenfolge.
  const images = await page.evaluate(() => [64, 96, 128].map((width) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = 80;
    const context = canvas.getContext('2d');
    context.fillStyle = '#24528f';
    context.fillRect(0, 0, width, 80);
    return canvas.toDataURL('image/png').split(',')[1];
  }));
  return images.map((data, index) => ({
    name: `test-${index + 1}.png`, mimeType: 'image/png', buffer: Buffer.from(data, 'base64'),
  }));
}

export function pdfFile() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 3 /Kids [3 0 R 4 0 R 5 0 R] >>',
    ...[100, 150, 200].map((width) =>
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} 100] /Resources << >> >>`),
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += offset.toString().padStart(10, '0') + ' 00000 n \n';
  pdf += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { name: 'seiten.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) };
}
