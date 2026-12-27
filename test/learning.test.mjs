import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import 'fake-indexeddb/auto';
import { db } from '../public/js/db.js';
import { learningTree } from '../public/js/learning.js';
globalThis.document = {};
globalThis.window = new EventTarget();

const {
  buildBackup, createNote, deleteSubject, importFile, saveLearningNode, saveSubject, trashNote,
} = await import('../public/js/notes.js');

const stores = ['subjects', 'notes', 'bodies', 'tombstones', 'bases', 'assets'];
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
      for (const topic of ['Grundlagen', 'Übungen']) {
        await add(subjectId + ':' + topic, 'topic', subjectId, topic);
      }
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
      const topics = tree.children(subject);
      assert.deepEqual(topics.map((entry) => entry.name), ['Grundlagen', 'Übungen']);
      for (const topic of topics) {
        assert.equal(topic.learningArea.parentId, subject.id);
        assert.deepEqual(tree.paths.get(topic.id), [year.name, subject.name]);
      }
    }
  }
}

test('manages multiple years, subjects and topics independently', async () => {
  const years = await makeHierarchy();
  await assertHierarchy(years);
  const [first, second] = years;
  const math = first + ':Mathematik';
  const biology = first + ':Biologie';
  const topic = math + ':Grundlagen';

  await saveLearningNode({ id: first, name: ' Jahr 1 ' }, true);
  await saveLearningNode({ id: math, name: 'Algebra' }, true);
  await saveLearningNode({ id: topic, name: 'Lineare Gleichungen' }, true);
  const tree = learningTree(await db.allSubjects());
  assert.deepEqual(tree.paths.get(topic), ['Jahr 1', 'Algebra']);
  assert.deepEqual(tree.paths.get(biology + ':Grundlagen'), ['Jahr 1', 'Biologie']);
  assert.deepEqual(tree.paths.get(second + ':Mathematik:Grundlagen'), [second, 'Mathematik']);
  assert.equal((await db.get('subjects', topic)).name, 'Lineare Gleichungen');
  assert.equal((await db.get('subjects', math + ':Übungen')).name, 'Übungen');

  await assert.rejects(add('invalid', 'topic', first));
  await deleteSubject({ id: topic });
  assert.equal(await db.get('subjects', topic), undefined);
  assert.ok(await db.get('subjects', math + ':Übungen'));
  await deleteSubject({ id: math });
  assert.equal(await db.get('subjects', math + ':Übungen'), undefined);
  assert.ok(await db.get('subjects', biology));
  await deleteSubject({ id: first });
  assert.equal(await db.get('subjects', biology + ':Grundlagen'), undefined);
  await assertHierarchy([second]);
  await assert.rejects(add('late-child', 'subject', first));
  await assert.rejects(saveLearningNode({ id: first, name: 'Gelöscht' }, true));
});

test('cascade deletion preserves active and trashed notes and existing folders', async () => {
  const [first, second] = await makeHierarchy();
  await saveSubject({ id: 'folder', name: 'Existing folder' });
  const topic = first + ':Biologie:Grundlagen';
  const otherTopic = second + ':Biologie:Grundlagen';
  const firstNote = await createNote({ title: 'First', subjectId: topic, kind: 'quick' });
  const secondNote = await createNote({ title: 'Second', subjectId: topic, kind: 'quick' });
  const otherNote = await createNote({ subjectId: otherTopic, kind: 'quick' });
  const folderNote = await createNote({ subjectId: 'folder', kind: 'quick' });
  await trashNote(secondNote);
  const notes = [firstNote, secondNote, otherNote, folderNote];
  const bodies = await Promise.all(notes.map((note) => db.get('bodies', note.id)));

  await deleteSubject({ id: first });
  for (const [index, note] of notes.entries()) assert.deepEqual(await db.get('bodies', note.id), bodies[index]);
  assert.equal((await db.get('notes', firstNote.id)).subjectId, null);
  assert.equal((await db.get('notes', secondNote.id)).subjectId, null);
  assert.equal((await db.get('notes', secondNote.id)).trashed, secondNote.trashed);
  assert.equal((await db.get('notes', otherNote.id)).subjectId, otherTopic);
  assert.equal((await db.get('notes', folderNote.id)).subjectId, 'folder');
  assert.equal((await db.all('tombstones')).length, 7);
  await assertHierarchy([second]);
});

function saveMaterial(id, parentId, category, name = id, edit = false) {
  return saveLearningNode({ id, name, learningArea: { kind: 'material', parentId, category } }, edit);
}

test('manages materials only within their topic and includes them in backups', async () => {
  await add('year', 'year', null);
  await add('subject', 'subject', 'year');
  const topic = await add('topic', 'topic', 'subject');
  const other = await add('other', 'topic', 'subject');
  await assert.rejects(saveMaterial('invalid', 'subject', 'Schulbuch'), /übergeordnete/);
  await assert.rejects(saveMaterial('invalid', topic.id, 'Unbekannt'), /Kategorie/);
  await assert.rejects(saveMaterial('invalid', topic.id, 'Schulbuch', '  '), /Name/);
  await saveMaterial('book', topic.id, 'Schulbuch', '  Kapitel 3  ');
  await saveMaterial('exercise', other.id, 'Übungsaufgabe');
  const edited = await saveMaterial('book', other.id, 'Hefteintrag', 'Zusammenfassung', true);
  assert.equal(edited.learningArea.parentId, topic.id);
  let tree = learningTree(await db.allSubjects());
  assert.deepEqual(tree.children(topic), [edited]);
  assert.equal(tree.paths.has(edited.id), false);
  assert.deepEqual(await db.all('notes'), []);

  const backup = await buildBackup();
  await reset();
  await importFile(backup);
  tree = learningTree(await db.allSubjects());
  assert.equal(tree.children(topic)[0].name, 'Zusammenfassung');
  assert.equal(tree.children(topic)[0].learningArea.category, 'Hefteintrag');

  await deleteSubject(edited);
  assert.deepEqual(learningTree(await db.allSubjects()).children(topic), []);
  await assert.rejects(saveMaterial(edited.id, topic.id, 'Schulbuch', 'Gelöscht', true));
  assert.equal((await db.get('tombstones', 'subject:book')).itemId, 'book');
  await deleteSubject({ id: 'subject' });
  assert.equal(await db.get('subjects', 'exercise'), undefined);
  assert.equal((await db.get('tombstones', 'subject:exercise')).itemId, 'exercise');
});

test('backs up and restores the complete hierarchy, including empty nodes', async () => {
  const years = await makeHierarchy();
  const topic = years[0] + ':Biologie:Grundlagen';
  const note = await createNote({ subjectId: topic, kind: 'quick' });
  await add('empty-year', 'year', null);
  await add('empty-subject', 'subject', years[0]);
  const backup = await buildBackup();

  await deleteSubject({ id: 'empty-year' });
  await importFile(backup);
  assert.equal(await db.get('tombstones', 'subject:empty-year'), undefined);

  await reset();
  await importFile(backup);
  assert.equal((await db.get('notes', note.id)).subjectId, topic);
  assert.ok(await db.get('bodies', note.id));
  const entries = await db.allSubjects();
  const tree = learningTree(entries);
  assert.deepEqual(tree.children(await db.get('subjects', 'empty-year')), []);
  assert.deepEqual(tree.children(await db.get('subjects', 'empty-subject')), []);
  assert.equal(entries.length, 16);
  await deleteSubject({ id: 'empty-year' });
  await deleteSubject({ id: 'empty-subject' });
  await assertHierarchy(years);
});

test('converts the previous flat format without changing topic IDs or note assignments', async () => {
  const legacy = { schoolYear: '2026/27', subject: 'Mathematik' };
  const migratedIds = async () => {
    const tree = learningTree(await db.allSubjects());
    const [year] = tree.children(null);
    const [subject] = tree.children(year);
    return [year.id, subject.id, ...tree.children(subject).map((entry) => entry.id)];
  };
  await saveSubject({ id: 'a', name: 'Zahlen', learningArea: legacy });
  await saveSubject({ id: 'b', name: 'Formen', learningArea: legacy });
  const note = await createNote({ subjectId: 'b', kind: 'quick' });
  const ids = await migratedIds();
  assert.deepEqual(ids.slice(2), ['a', 'b']);
  assert.deepEqual(await migratedIds(), ids);
  assert.equal((await db.get('notes', note.id)).subjectId, 'b');
  await reset();
  await saveSubject({ id: 'b', name: 'Formen', learningArea: legacy });
  assert.deepEqual(await migratedIds(), [...ids.slice(0, 2), 'b']);
});

test('sync sends and restores all three levels and propagates branch deletions', async (t) => {
  const years = await makeHierarchy();
  const topic = years[0] + ':Biologie:Grundlagen';
  const note = await createNote({ subjectId: topic, kind: 'quick' });
  await saveMaterial('book', topic, 'Schulbuch', 'Kapitel 3');
  await saveMaterial('exercise', topic, 'Übungsaufgabe');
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
  assert.equal(remote.size, 17);
  assert.equal(remote.get('subject:book').data.learningArea.category, 'Schulbuch');
  assert.deepEqual(remote.get('subject:' + topic).data.learningArea, { kind: 'topic', parentId: years[0] + ':Biologie' });

  await reset();
  account.cursor = 0;
  const syncB = await import('../public/js/sync.js?device=b');
  await syncB.syncNow();
  assert.equal(syncB.getStatus().state, 'synced');
  await assertHierarchy(years);
  assert.equal((await db.get('notes', note.id)).subjectId, topic);

  assert.equal((await db.get('subjects', 'book')).name, 'Kapitel 3');
  await saveMaterial('book', topic, 'Hefteintrag', 'Zusammenfassung', true);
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
});
