import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const cases = [
  {
    test: 'LB-01', file: 'public/js/db.js',
    original: '...note, subjectId: null, updated: Math.max(now,',
    changed: '...note, updated: Math.max(now,',
    failure: 'Notiz wird beim Löschen nur aus dem Fach entfernt',
  },
  {
    test: 'LM-01', file: 'public/js/db.js',
    original: 'node.category = category;',
    changed: 'node.category = current?.learningArea.category ?? category;',
    failure: 'Hefteintrag',
  },
  {
    test: 'TAG-01', file: 'public/js/db.js',
    original: "throw new Error('Ein Tag mit diesem Namen ist bereits vorhanden.');",
    changed: '/* allow a duplicate name */',
    failure: 'bereits vorhanden',
  },
  {
    test: 'IMG-01', file: 'public/js/material-images.js',
    original: 'setZoom(false);',
    changed: '/* retain zoom when changing images */',
    failure: 'Vergrößern',
  },
  {
    test: 'IMG-02', file: 'public/js/material-images.js',
    original: 'return deleteImages(picked);',
    changed: 'return deleteImages(new Set([picked.values().next().value]));',
    failure: 'Nur das nicht ausgewählte Bild bleibt gespeichert',
  },
  {
    test: 'IMG-03', file: 'public/js/material-images.js',
    original: 'reordered.splice(to, 0, moved);',
    changed: 'reordered.splice(from, 0, moved);',
    failure: 'Breite und Reihenfolge der geladenen Vorschaubilder',
  },
  {
    test: 'PDF-01', file: 'public/js/material-images.js',
    original: 'selected = entries.filter(({ checkbox }) => checkbox.checked).map(({ number }) => number);',
    changed: 'selected = entries.slice(0, 2).map(({ number }) => number);',
    failure: 'Nur PDF-Seite 1 und 3 sind in Dokumentreihenfolge gespeichert',
  },
  {
    test: 'CAM-01', file: 'public/js/material-camera.js',
    original: 'confirmed.push(draft);',
    changed: 'confirmed.unshift(draft);',
    failure: 'Nur die Ersatzaufnahme erscheint vor der letzten Seite',
  },
  {
    test: 'CAM-02', file: 'public/js/material-camera.js',
    original: 'resolve(accepted ? confirmed : []);',
    changed: 'resolve(confirmed);',
    failure: 'Abbruch speichert auch bestätigte Entwürfe nicht',
  },
  {
    test: 'CAM-03', file: 'public/js/material-camera.js',
    original: "case 'NotAllowedError':",
    changed: "case 'NotReadableError':",
    failure: 'Kamerazugriff verweigert',
  },
  {
    test: 'CAM-04', file: 'public/js/util.js',
    original: "return pickFile('image/*', multiple, { capture: 'environment' });",
    changed: "return pickFile('image/*', multiple);",
    failure: 'Die native Fotoauswahl fordert die rückseitige Kamera an',
  },
  {
    test: 'CAM-05', file: 'public/js/material-camera.js',
    original: 'if (closed) { stop(opened); return; }',
    changed: 'if (closed) return;',
    failure: 'Ein verspätet gelieferter Kamerastream wird beendet',
  },
  {
    test: 'REG-01', file: 'public/js/editor.js',
    original: 'this.applyOp(op, 1);',
    changed: '/* redo updates history without reapplying the edit */',
    failure: 'stroke',
  },
  {
    test: 'REG-02', file: 'public/js/notes.js',
    original: 'delete meta.trashed; await touchMeta(meta);',
    changed: 'await touchMeta(meta);',
    failure: 'toHaveCount',
  },
  {
    test: 'REG-03', file: 'public/js/library.js',
    original: 'current.subjectId = id;',
    changed: '/* keep the original folder */',
    failure: 'toHaveCount',
  },
  {
    test: 'OFF-01', file: 'public/sw.js',
    original: "if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;",
    changed: "if (req.mode === 'navigate' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;",
    failure: 'Offline-Neuladen aus dem Service-Worker-Cache',
  },
  {
    test: 'SYNC-01', file: 'public/js/sync.js',
    original: 'if ((await push()) && rounds < 3) r.again = true;',
    changed: '/* skip uploading local changes */',
    failure: 'Open Synchronisiert',
  },
  {
    test: 'BACK-01', file: 'public/js/notes.js',
    original: 'const ids = new Set(materialIds);',
    changed: 'const ids = new Set();',
    failure: 'Bilddatei ist im Backup enthalten',
  },
  {
    test: 'BACK-01', file: 'public/js/notes.js',
    original: 'const ids = new Set(materialIds);',
    changed: 'const ids = new Set([...materialIds].slice(0, -1));',
    failure: 'Kameraaufnahme ist im Backup enthalten',
  },
  {
    test: 'SYNC-01', file: 'public/js/sync.js',
    original: 'await uploadAssets(materialImageIds(s), { required: true });',
    changed: 'await uploadAssets(materialImageIds(s).slice(0, -1), { required: true });',
    failure: 'Datei der Kameraaufnahme ist auf Gerät B angekommen',
  },
];

const cli = resolve('node_modules/@playwright/test/cli.js');
const requested = process.argv.slice(2);
const selected = cases.filter(({ test }) => !requested.length || requested.includes(test));
if (requested.some((id) => !cases.some(({ test }) => test === id))) {
  throw new Error('Unbekannte Test-ID für die Mutationsprüfung');
}

function run(cwd, id) {
  const result = spawnSync(process.execPath, [cli, 'test', '--project=chromium', '--grep', id, '--reporter=json'], {
    cwd, encoding: 'utf8',
  });
  if (result.error) throw result.error;
  const report = JSON.parse(result.stdout);
  const tests = report.suites.flatMap((suite) => suite.specs.flatMap((spec) => spec.tests));
  if (report.errors.length || tests.length !== 1 || tests[0].results.length !== 1) {
    throw new Error(`Kein auswertbarer Einzeltest für ${id}: ${result.stdout}\n${result.stderr}`);
  }
  return { code: result.status, ...tests[0].results[0] };
}

const cwd = await mkdtemp(join(tmpdir(), 'inknote-mutations-'));
try {
  for (const path of ['public', 'functions', 'wrangler.toml', 'schema.sql', 'e2e', 'playwright.config.mjs', 'package.json']) {
    await cp(path, join(cwd, path), { recursive: true });
  }
  await symlink(resolve('node_modules'), join(cwd, 'node_modules'), 'dir');
  for (const mutation of selected) {
    const { test, file, original, changed, failure } = mutation;
    const path = join(cwd, file);
    const source = await readFile(path, 'utf8');
    if (source.split(original).length !== 2) throw new Error(`Mutation in ${file} ist nicht eindeutig: ${test}`);

    const baseline = run(cwd, test);
    if (baseline.code !== 0 || baseline.status !== 'passed') {
      throw new Error(`Unveränderter Test ${test} fehlgeschlagen: ${baseline.error?.message}`);
    }

    try {
      await writeFile(path, source.replace(original, changed));
      const mutant = run(cwd, test);
      if (mutant.code !== 1 || mutant.status !== 'failed' || !mutant.error?.message.includes(failure)) {
        throw new Error(`Mutation ${test}: erwarteter Fehler „${failure}“, erhalten: ${mutant.status} ${mutant.error?.message ?? ''}`);
      }
      console.log(`${test}: Original bestanden, Mutation erkannt (${failure})`);
    } finally {
      await writeFile(path, source);
    }
  }
} finally {
  await rm(cwd, { force: true, recursive: true });
}
