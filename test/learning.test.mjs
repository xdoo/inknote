import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import 'fake-indexeddb/auto';
import { db } from '../public/js/db.js';
import { tagIdForName } from '../public/js/tags.js';
import { learningTree } from '../public/js/learning.js';
globalThis.document = {};
globalThis.window = new EventTarget();

const {
  buildBackup, createNote, deleteSubject, importFile, saveLearningNode, saveMaterialImages, saveNote, saveSubject, trashNote,
} = await import('../public/js/notes.js');

const stores = ['subjects', 'notes', 'bodies', 'tombstones', 'bases', 'assets', 'tags'];
const reset = () => Promise.all(stores.map((name) => db.clear(name)));
beforeEach(reset);

function add(id, kind, parentId, name = id) {
  return saveLearningNode({ id, name, learningArea: { kind, parentId } });
}

async function makeHierarchy() {
  const years = ['2026/27', '2027/28'];
  for (const year of years) await add(year, 'year', null);
  const emptyTree = learningTree(await db.allSubjects());
  assert.deepEqual(emptyTree.children(null).map((entry) => entry.id), years);
  assert.deepEqual(emptyTree.children(emptyTree.children(null)[0]), []);

  for (const year of years) {
    for (const subject of ['Mathematik', 'Biologie']) {
      const subjectId = year + ':' + subject;
      await add(subjectId, 'subject', year, subject);
      const entry = await db.get('subjects', subjectId);
      assert.deepEqual(learningTree(await db.allSubjects()).children(entry), []);
    }
  }
  return years;
}

async function assertHierarchy(years) {
  const tree = learningTree(await db.allSubjects());
  const roots = tree.children(null);
  assert.deepEqual(roots.map((entry) => entry.id), years);
  for (const year of roots) {
    const subjects = tree.children(year);
    assert.deepEqual(subjects.map((entry) => entry.name), ['Biologie', 'Mathematik']);
    for (const subject of subjects) {
      assert.equal(subject.learningArea.parentId, year.id);
      assert.deepEqual(tree.children(subject), []);
      assert.deepEqual(tree.paths.get(subject.id), [year.name]);
    }
  }
}

test('manages years and subjects independently without creating topic nodes', async () => {
  const years = await makeHierarchy();
  await assertHierarchy(years);
  const [first, second] = years;
  const math = first + ':Mathematik';
  const biology = first + ':Biologie';

  await saveLearningNode({ id: first, name: ' Jahr 1 ' }, true);
  await saveLearningNode({ id: math, name: 'Algebra' }, true);
  const tree = learningTree(await db.allSubjects());
  assert.deepEqual(tree.paths.get(math), ['Jahr 1']);
  assert.deepEqual(tree.paths.get(second + ':Mathematik'), [second]);
  assert.equal((await db.get('subjects', math)).name, 'Algebra');
  await assert.rejects(add('invalid', 'topic', math));

  await deleteSubject({ id: math });
  assert.equal(await db.get('subjects', math), undefined);
  assert.ok(await db.get('subjects', biology));
  await deleteSubject({ id: first });
  assert.equal(await db.get('subjects', biology), undefined);
  await assertHierarchy([second]);
  await assert.rejects(add('late-child', 'subject', first));
  await assert.rejects(saveLearningNode({ id: first, name: 'Gelöscht' }, true));
});

test('the library creates a note for the chosen subject and lists it after refresh', async () => {
  const { Library } = await import('../public/js/library.js');
  const [year] = await makeHierarchy();
  const math = year + ':Mathematik';
  const biology = year + ':Biologie';
  const opened = [];
  const library = Object.assign(Object.create(Library.prototype), {
    view: 'folder:' + biology, query: '',
    openNote: (id) => opened.push(id), render() {},
  });

  await library.create({ subjectId: math });
  const [id] = opened;
  assert.equal((await db.get('notes', id)).subjectId, math);
  assert.equal((await db.get('bodies', id)).pages.length, 1);

  await library.refresh();
  assert.deepEqual(library.visibleNotes(), []);
  library.view = 'folder:' + math;
  assert.deepEqual(library.visibleNotes().map((note) => note.id), [id]);

  library.view = 'folder:' + biology;
  await library.create();
  await library.refresh();
  assert.deepEqual(library.visibleNotes().map((note) => note.id), [opened[1]]);
  library.view = 'folder:' + math;
  assert.deepEqual(library.visibleNotes().map((note) => note.id), [id]);
});

test('cascade deletion preserves active and trashed notes and existing folders', async () => {
  const [first, second] = await makeHierarchy();
  await saveSubject({ id: 'folder', name: 'Existing folder' });
  const subject = first + ':Biologie';
  const otherSubject = second + ':Biologie';
  const firstNote = await createNote({ title: 'First', subjectId: subject, kind: 'quick' });
  const secondNote = await createNote({ title: 'Second', subjectId: subject, kind: 'quick' });
  const otherNote = await createNote({ subjectId: otherSubject, kind: 'quick' });
  const folderNote = await createNote({ subjectId: 'folder', kind: 'quick' });
  await trashNote(secondNote);
  const notes = [firstNote, secondNote, otherNote, folderNote];
  const bodies = await Promise.all(notes.map((note) => db.get('bodies', note.id)));

  await deleteSubject({ id: first });
  for (const [index, note] of notes.entries()) assert.deepEqual(await db.get('bodies', note.id), bodies[index]);
  assert.equal((await db.get('notes', firstNote.id)).subjectId, null);
  assert.equal((await db.get('notes', secondNote.id)).subjectId, null);
  assert.equal((await db.get('notes', secondNote.id)).trashed, secondNote.trashed);
  assert.equal((await db.get('notes', otherNote.id)).subjectId, otherSubject);
  assert.equal((await db.get('notes', folderNote.id)).subjectId, 'folder');
  assert.equal((await db.all('tombstones')).length, 3);
  await assertHierarchy([second]);
});

function saveMaterial(id, parentId, category, name = id, edit = false) {
  return saveLearningNode({ id, name, learningArea: { kind: 'material', parentId, category } }, edit);
}

test('manages materials only within their subject and includes them in backups', async () => {
  await add('year', 'year', null);
  await add('subject', 'subject', 'year');
  const subject = await db.get('subjects', 'subject');
  const other = await add('other', 'subject', 'year');
  await assert.rejects(saveMaterial('invalid', 'year', 'Schulbuch'), /übergeordnete/);
  await assert.rejects(saveMaterial('invalid', subject.id, 'Unbekannt'), /Kategorie/);
  await assert.rejects(saveMaterial('invalid', subject.id, 'Schulbuch', '  '), /Name/);
  await saveMaterial('book', subject.id, 'Schulbuch', '  Kapitel 3  ');
  await saveMaterial('exercise', other.id, 'Übungsaufgabe');
  const edited = await saveMaterial('book', other.id, 'Hefteintrag', 'Zusammenfassung', true);
  assert.equal(edited.learningArea.parentId, subject.id);
  let tree = learningTree(await db.allSubjects());
  assert.deepEqual(tree.children(subject), [edited]);
  assert.equal(tree.paths.has(edited.id), false);
  assert.deepEqual(await db.all('notes'), []);

  const backup = await buildBackup();
  await reset();
  await importFile(backup);
  tree = learningTree(await db.allSubjects());
  assert.equal(tree.children(subject)[0].name, 'Zusammenfassung');
  assert.equal(tree.children(subject)[0].learningArea.category, 'Hefteintrag');

  await deleteSubject(edited);
  assert.deepEqual(learningTree(await db.allSubjects()).children(subject), []);
  await assert.rejects(saveMaterial(edited.id, subject.id, 'Schulbuch', 'Gelöscht', true));
  assert.equal((await db.get('tombstones', 'subject:book')).itemId, 'book');
  await deleteSubject(other);
  assert.equal(await db.get('subjects', 'exercise'), undefined);
  assert.equal((await db.get('tombstones', 'subject:exercise')).itemId, 'exercise');
});

test('backs up and restores the complete hierarchy, including empty nodes', async () => {
  const years = await makeHierarchy();
  const subject = years[0] + ':Biologie';
  const note = await createNote({ subjectId: subject, kind: 'quick' });
  await add('empty-year', 'year', null);
  await add('empty-subject', 'subject', years[0]);
  const backup = await buildBackup();

  await deleteSubject({ id: 'empty-year' });
  await importFile(backup);
  assert.equal(await db.get('tombstones', 'subject:empty-year'), undefined);

  await reset();
  await importFile(backup);
  assert.equal((await db.get('notes', note.id)).subjectId, subject);
  assert.ok(await db.get('bodies', note.id));
  const entries = await db.allSubjects();
  const tree = learningTree(entries);
  assert.deepEqual(tree.children(await db.get('subjects', 'empty-year')), []);
  assert.deepEqual(tree.children(await db.get('subjects', 'empty-subject')), []);
  assert.equal(entries.length, 8);
  await deleteSubject({ id: 'empty-year' });
  await deleteSubject({ id: 'empty-subject' });
  await assertHierarchy(years);
});

test('converts the flat format and preserves the original topic information', async () => {
  const legacy = { schoolYear: '2026/27', subject: 'Mathematik' };
  const migratedIds = async () => {
    const tree = learningTree(await db.allSubjects());
    const [year] = tree.children(null);
    const [subject] = tree.children(year);
    assert.deepEqual(tree.children(subject), []);
    return [year.id, subject.id];
  };
  await saveSubject({ id: 'a', name: 'Zahlen', learningArea: legacy });
  await saveSubject({ id: 'b', name: 'Formen', learningArea: legacy });
  const note = await createNote({ subjectId: 'b', kind: 'quick' });
  const ids = await migratedIds();
  const migrated = await db.get('notes', note.id);
  assert.equal(migrated.subjectId, ids[1]);
  assert.equal(migrated.formerTopic, undefined);
  const [tag] = await db.all('tags');
  assert.equal(tag.name, 'Formen');
  assert.deepEqual(migrated.tagIds, [tag.id]);
  assert.equal(migrated.bodyRev, note.bodyRev);
  assert.deepEqual(await migratedIds(), ids);
  assert.deepEqual(await db.get('notes', note.id), migrated);
  await reset();
  await saveSubject({ id: 'b', name: 'Formen', learningArea: legacy });
  assert.deepEqual(await migratedIds(), ids);
});

test('migrates a three-level backup with multiple topics into the same subject', async () => {
  const years = await makeHierarchy();
  const subject = years[0] + ':Mathematik';
  const otherSubject = years[1] + ':Mathematik';
  await saveSubject({ id: 'fractions', name: 'Brüche', learningArea: { kind: 'topic', parentId: subject } });
  await saveSubject({ id: 'geometry', name: 'Geometrie', learningArea: { kind: 'topic', parentId: subject } });
  await saveSubject({ id: 'book', name: 'Kapitel 3', learningArea: { kind: 'material', parentId: 'geometry', category: 'Schulbuch' } });
  const notes = [
    await createNote({ subjectId: 'fractions', kind: 'quick' }),
    await createNote({ subjectId: 'geometry', kind: 'quick' }),
    await createNote({ subjectId: otherSubject, kind: 'quick' }),
  ];
  await trashNote(notes[1]);
  const bodies = await db.all('bodies');
  const backup = new Blob([JSON.stringify({
    format: 'inknote-backup', version: 1, subjects: await db.all('subjects'),
    notes: (await db.all('notes')).map((meta) => ({ meta, body: bodies.find((body) => body.id === meta.id) })),
  })]);
  await reset();
  await importFile(backup);
  const [active, trashed, unaffected] = await Promise.all(notes.map((note) => db.get('notes', note.id)));
  assert.equal(active.subjectId, subject);
  assert.equal(active.formerTopic, undefined);
  assert.deepEqual(active.tagIds, [await tagIdForName('brüche')]);
  assert.equal(trashed.subjectId, subject);
  assert.equal(trashed.trashed, notes[1].trashed);
  assert.equal(trashed.formerTopic, undefined);
  assert.deepEqual(trashed.tagIds, [await tagIdForName('geometrie')]);
  assert.equal(unaffected.subjectId, otherSubject);
  assert.deepEqual(await db.all('bodies'), bodies);
  const entries = await db.allSubjects();
  const tree = learningTree(entries);
  assert.deepEqual(tree.children(await db.get('subjects', subject)).map((item) => item.id), ['book']);
  assert.deepEqual((await db.get('subjects', 'book')).learningArea, {
    kind: 'material', parentId: subject, category: 'Schulbuch',
  });
  assert.deepEqual((await db.get('subjects', 'book')).tagIds, trashed.tagIds);
  await deleteSubject({ id: subject });
  assert.deepEqual((await db.get('notes', active.id)).tagIds, active.tagIds);
});

test('sync migrates previous topic assignments and propagates branch deletions', async (t) => {
  const years = await makeHierarchy();
  const subject = years[0] + ':Biologie';
  const topic = subject + ':Grundlagen';
  await saveSubject({ id: topic, name: 'Grundlagen', learningArea: { kind: 'topic', parentId: subject } });
  const note = await createNote({ subjectId: topic, kind: 'quick' });
  await saveSubject({ id: 'book', name: 'Kapitel 3', learningArea: { kind: 'material', parentId: topic, category: 'Schulbuch' } });
  const imageId = 'material_exercise';
  await saveMaterial('exercise', subject, 'Übungsaufgabe', 'Übung');
  await saveMaterialImages('exercise', {
    ids: [imageId], previousIds: [], blobs: [[imageId, new Blob(['exercise page'], { type: 'image/jpeg' })]],
  });
  const remote = new Map();
  const blobs = new Map();
  let seq = 0;
  let account = { token: 'test', user: { id: 'test' }, cursor: 0 };
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = {
    getItem: (key) => key === 'inknote.account' ? JSON.stringify(account) : null,
    setItem: (key, value) => { if (key === 'inknote.account') account = JSON.parse(value); },
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  t.after(() => {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else delete globalThis.localStorage;
    delete navigator.onLine;
  });
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.startsWith('/api/changes?since=')) {
      const cursor = Number(url.split('=')[1]);
      return Response.json({ items: [...remote.values()].filter((item) => item.seq > cursor), cursor: seq, more: false });
    }
    if (url === '/api/items') {
      const accepted = [];
      for (const item of JSON.parse(opts.body).items) {
        for (const id of item.data?.learningArea?.imageIds || []) assert.ok(blobs.has('a_' + id));
        const key = item.kind + ':' + item.id;
        if ((remote.get(key)?.updated || 0) > item.updated) continue;
        remote.set(key, { ...item, seq: ++seq });
        accepted.push(key);
      }
      return Response.json({ accepted });
    }
    if (url === '/api/blobs/missing') {
      return Response.json({ missing: JSON.parse(opts.body).keys.filter((key) => !blobs.has(key)) });
    }
    if (url.startsWith('/api/blob/')) {
      if (opts.method === 'PUT') blobs.set(url.split('/').pop(), opts.body);
      return new Response(blobs.get(url.split('/').pop()));
    }
    assert.fail('Unexpected request: ' + url);
  });

  const syncA = await import('../public/js/sync.js?device=a');
  await syncA.syncNow();
  assert.equal(syncA.getStatus().state, 'synced');
  assert.equal(remote.size, 11);
  assert.equal(remote.get('subject:book').data.learningArea.category, 'Schulbuch');
  assert.deepEqual(remote.get('subject:' + topic).data.learningArea, { kind: 'topic', parentId: years[0] + ':Biologie' });

  await reset();
  account.cursor = 0;
  const syncB = await import('../public/js/sync.js?device=b');
  await syncB.syncNow();
  assert.equal(syncB.getStatus().state, 'synced');
  assert.deepEqual((await db.get('subjects', 'exercise')).learningArea.imageIds, [imageId]);
  let downloaded;
  for (let attempt = 0; attempt < 50 && !downloaded; attempt++) {
    downloaded = await db.get('assets', imageId);
    if (!downloaded) await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.equal(downloaded?.type, 'image/jpeg');
  assert.equal(await downloaded.blob.text(), 'exercise page');
  const tagId = await tagIdForName('grundlagen');
  assert.deepEqual(remote.get('note:' + note.id).data.tagIds, [tagId]);
  assert.equal(remote.get('tag:' + tagId).data.name, 'Grundlagen');
  assert.equal((await db.get('notes', note.id)).subjectId, subject);
  assert.equal((await db.get('subjects', 'book')).name, 'Kapitel 3');
  assert.equal((await db.get('subjects', 'book')).learningArea.parentId, subject);

  const book = remote.get('subject:book');
  const remoteNote = remote.get('note:' + note.id);
  remote.set('subject:book', {
    ...book, updated: book.updated + 1, seq: ++seq,
    data: { ...book.data, name: 'Späte Änderung', learningArea: { kind: 'material', parentId: topic, category: 'Schulbuch' } },
  });
  const { tagIds, ...oldMeta } = remoteNote.data;
  remote.set('note:' + note.id, {
    ...remoteNote, updated: remoteNote.updated + 1, seq: ++seq,
    data: { ...oldMeta, title: 'Späte Notizänderung', subjectId: topic },
  });
  await syncB.syncNow();
  assert.equal(remote.get('subject:book').data.learningArea.parentId, subject);
  assert.equal(remote.get('subject:book').data.name, 'Späte Änderung');
  assert.equal(remote.get('note:' + note.id).data.subjectId, subject);
  assert.equal(remote.get('note:' + note.id).data.title, 'Späte Notizänderung');
  assert.deepEqual(remote.get('note:' + note.id).data.tagIds, tagIds);
  assert.deepEqual(remote.get('subject:book').data.tagIds, tagIds);

  await db.updateTag(tagId, 'Grundwissen');
  await syncB.syncNow();
  assert.equal(remote.get('tag:' + tagId).data.name, 'Grundwissen');
  await db.updateTag(tagId, null);
  await syncB.syncNow();
  assert.equal(remote.get('tag:' + tagId).deleted, 1);

  await saveMaterial('book', subject, 'Hefteintrag', 'Zusammenfassung', true);
  await deleteSubject({ id: 'exercise' });
  await syncB.syncNow();
  assert.equal(remote.get('subject:book').data.name, 'Zusammenfassung');
  assert.equal(remote.get('subject:book').data.learningArea.category, 'Hefteintrag');
  assert.equal(remote.get('subject:exercise').deleted, 1);

  await deleteSubject({ id: years[0] });
  await syncB.syncNow();
  assert.equal(syncB.getStatus().state, 'synced');
  assert.equal(remote.get('subject:' + topic).deleted, 1);
  assert.equal(remote.get('subject:book').deleted, 1);
  assert.equal(remote.get('note:' + note.id).data.subjectId, null);
  assert.deepEqual(await db.all('tombstones'), []);

  await reset();
  account.cursor = 0;
  const syncC = await import('../public/js/sync.js?device=c');
  await syncC.syncNow();
  assert.equal(syncC.getStatus().state, 'synced');
  await assertHierarchy(years.slice(1));
  assert.equal((await db.get('notes', note.id)).subjectId, null);
  assert.ok(await db.get('bodies', note.id));
  assert.equal((await db.get('tags', tagId)).deleted, true);
});

test('shares a tag catalog across entry types and preserves tags through autosave and backup', async () => {
  await add('year', 'year', null);
  await add('subject', 'subject', 'year');
  const staleEditor = await createNote({ kind: 'quick' });
  await db.saveNoteTags(staleEditor.id, [
    { name: ' Prüfung ', newTag: true }, { name: 'Zusammenfassung', newTag: true },
  ]);
  const [exam, summary] = (await db.all('tags')).sort((a, b) => a.name.localeCompare(b.name));
  const created = await saveLearningNode({
    id: 'book', name: 'Kapitel 3', learningArea: { kind: 'material', parentId: 'subject', category: 'Schulbuch' },
    tagSelection: [{ name: 'prüfung', newTag: true }, summary],
  });
  assert.deepEqual(created.tagIds, [exam.id, summary.id]);
  assert.equal((await db.all('tags')).length, 2);
  await assert.rejects(db.updateTag(exam.id, 'zusammenfassung'), /bereits vorhanden/);
  await saveNote(staleEditor, await db.get('bodies', staleEditor.id));
  assert.deepEqual((await db.get('notes', staleEditor.id)).tagIds, [exam.id, summary.id]);
  await db.saveNoteTags(staleEditor.id, [exam]);
  assert.deepEqual((await db.get('notes', staleEditor.id)).tagIds, [exam.id]);
  assert.deepEqual((await db.get('subjects', created.id)).tagIds, [exam.id, summary.id]);

  await db.updateTag(exam.id, 'Klausur');
  await db.updateTag(summary.id, null);
  const backup = await buildBackup();
  await reset();
  await importFile(backup);
  assert.equal((await db.get('tags', exam.id)).name, 'Klausur');
  assert.equal((await db.get('tags', summary.id)).deleted, true);
  assert.deepEqual((await db.get('notes', staleEditor.id)).tagIds, [exam.id]);
  assert.deepEqual((await db.get('subjects', created.id)).tagIds, [exam.id, summary.id]);
  const deleted = await db.get('tags', summary.id);
  assert.equal(await db.applyRecordChange({
    kind: 'tag', id: deleted.id, updated: deleted.updated + 1, data: { name: 'Alter Stand' },
  }), false);
  await db.saveNoteTags(staleEditor.id, [{ name: summary.name, newTag: true }]);
  const [replacement] = (await db.get('notes', staleEditor.id)).tagIds;
  assert.notEqual(replacement, summary.id);
  assert.equal((await db.get('tags', replacement)).name, summary.name);
});

test('migrates formerTopic metadata from backups without topic redirects', async () => {
  const note = await createNote({ kind: 'quick' });
  const body = await db.get('bodies', note.id);
  const formerTopic = { id: 'old', name: 'Geometrie' };
  const subjects = [
    { id: 'year', name: 'Schuljahr', learningArea: { kind: 'year', parentId: null } },
    { id: 'subject', name: 'Mathematik', learningArea: { kind: 'subject', parentId: 'year' } },
    { id: 'book', name: 'Kapitel 3', learningArea: { kind: 'material', parentId: 'subject', category: 'Schulbuch', formerTopic } },
  ];
  const backup = new Blob([JSON.stringify({ format: 'inknote-backup', subjects,
    notes: [{ meta: { ...note, subjectId: 'subject', formerTopic }, body }] })]);
  await reset();
  await importFile(backup);
  const [tag] = await db.all('tags');
  assert.equal(tag.name, formerTopic.name);
  assert.deepEqual((await db.get('notes', note.id)).tagIds, [tag.id]);
  assert.deepEqual((await db.get('subjects', 'book')).tagIds, [tag.id]);

  await db.updateTag(tag.id, null);
  await db.put('notes', { ...note, formerTopic });
  await db.allSubjects();
  assert.deepEqual((await db.get('notes', note.id)).tagIds, []);
  assert.equal((await db.get('tags', tag.id)).deleted, true);
});

test('saves material images atomically and round-trips the remaining images in order', async (t) => {
  const { collectGarbage } = await import('../public/js/db.js');
  const { FileReader } = globalThis;
  globalThis.FileReader = class {
    async readAsDataURL(blob) {
      this.result = 'data:' + blob.type + ';base64,' + Buffer.from(await blob.arrayBuffer()).toString('base64');
      this.onload();
    }
  };
  t.after(() => { if (FileReader) globalThis.FileReader = FileReader; else delete globalThis.FileReader; });

  await add('year', 'year', null);
  await add('subject', 'subject', 'year');
  const entry = { id: 'book', name: 'Schulbuch', learningArea: { kind: 'material', parentId: 'subject', category: 'Schulbuch' } };
  const ids = ['material_first', 'material_second'];
  const jpeg = (text) => new Blob([text], { type: 'image/jpeg' });
  const images = { ids, previousIds: [], blobs: [[ids[0], jpeg('page 1')], [ids[1], jpeg('page 2')]] };
  await assert.rejects(saveMaterialImages(entry.id, images), /nicht mehr verfügbar/);
  assert.deepEqual(await db.keys('assets'), []);
  await saveLearningNode(entry);
  await saveMaterialImages(entry.id, images);
  await collectGarbage();
  assert.equal(await (await db.get('assets', ids[0])).blob.text(), 'page 1');

  const third = 'material_third';
  await saveLearningNode({ id: entry.id, name: 'Kapitel 3', learningArea: { category: 'Hefteintrag' } }, true);
  const ordered = [third, ids[1]];
  await saveMaterialImages(entry.id, { ids: ordered, previousIds: ids, blobs: [[third, jpeg('page 3')]] });
  await assert.rejects(saveMaterialImages(entry.id, { ids: [], previousIds: ids, blobs: [] }), /zwischenzeitlich/);
  const backup = await buildBackup();
  assert.deepEqual(Object.keys(JSON.parse(await backup.text()).assets), ordered);

  await reset();
  await importFile(backup);
  const restored = await db.get('subjects', entry.id);
  assert.deepEqual(restored.learningArea.imageIds, ordered);
  assert.equal(restored.name, 'Kapitel 3');
  assert.equal(restored.learningArea.category, 'Hefteintrag');
  assert.equal(await (await db.get('assets', third)).blob.text(), 'page 3');
  assert.equal(await (await db.get('assets', ids[1])).blob.text(), 'page 2');
  await deleteSubject({ id: 'year' });
  await collectGarbage();
  assert.deepEqual(await db.keys('assets'), []);
});
