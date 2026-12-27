// IndexedDB storage. The device copy is always the source of truth for the
// UI; the sync engine copies changes to and from the cloud in the background.
//   notes      – lightweight metadata for the library (title, folder, thumb…)
//   bodies     – the heavy part of a note (pages, items, recordings)
//   subjects   – folders and learning areas
//   assets     – binary blobs (images, PDF page renders, audio, fonts)
//   tombstones – deletions waiting to be synced
//   bases      – ids each note had at its last sync (for merging offline edits)

import { LEARNING_CHILD, MATERIAL_CATEGORIES, legacyLearningParents } from './learning.js';

const DB_NAME = 'inknote';
const VERSION = 2;
let dbp;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of ['notes', 'bodies', 'subjects', 'assets', 'tombstones', 'bases']) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // another tab opened a newer version: let it upgrade, reopen next time
      db.onversionchange = () => { db.close(); dbp = null; };
      resolve(db);
    };
    req.onerror = () => { dbp = null; reject(req.error); };
    req.onblocked = () => console.warn('Inknote: close other tabs to finish updating storage');
  });
  return dbp;
}

function wrap(req) {
  return new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
}

async function store(name, mode = 'readonly') {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

async function subjectTransaction(run, extraStores = []) {
  const database = await open();
  return new Promise((resolve, reject) => {
    const tx = database.transaction(['subjects', ...extraStores], 'readwrite');
    const subjects = tx.objectStore('subjects');
    let result, failure;
    const read = (request, apply) => {
      request.onsuccess = () => {
        try { result = apply(request.result); }
        catch (error) { failure = error; tx.abort(); }
      };
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure || tx.error);
    run(subjects, tx, read);
  });
}

function changeSubjects(change, extraStores) {
  return subjectTransaction((subjects, tx, read) =>
    read(subjects.getAll(), (entries) => change(entries, subjects, tx)), extraStores);
}

export const db = {
  async all(name) { return wrap((await store(name)).getAll()); },
  async get(name, id) { return wrap((await store(name)).get(id)); },
  async put(name, value) { return wrap((await store(name, 'readwrite')).put(value)); },
  async del(name, id) { return wrap((await store(name, 'readwrite')).delete(id)); },
  async allSubjects() {
    const entries = await this.all('subjects');
    const legacy = entries.filter(({ learningArea }) => typeof learningArea?.schoolYear === 'string'
      && typeof learningArea.subject === 'string' && !learningArea.kind);
    if (!legacy.length && !entries.some((entry) => entry.learningArea?.kind === 'topic')) return entries;
    const parentIds = new Map(await Promise.all(legacy.map(async ({ id, learningArea }) =>
      [id, await legacyLearningParents(learningArea)])));

    return changeSubjects((current, store, tx) => {
      const byId = new Map(current.map((entry) => [entry.id, entry]));
      const add = (entry) => {
        if (byId.has(entry.id)) return;
        byId.set(entry.id, entry);
        store.put(entry);
      };
      for (const previous of legacy) {
        const topic = byId.get(previous.id);
        if (!topic || topic.updated !== previous.updated || topic.learningArea?.kind
          || topic.learningArea?.schoolYear !== previous.learningArea.schoolYear
          || topic.learningArea.subject !== previous.learningArea.subject) continue;
        const { schoolYear, subject } = topic.learningArea;
        const [yearId, subjectId] = parentIds.get(topic.id);
        const updated = Math.max(Date.now(), (topic.updated || 0) + 1);
        const { color, order } = topic;
        add({ id: yearId, name: schoolYear, color, order, updated, learningArea: { kind: 'year', parentId: null } });
        add({ id: subjectId, name: subject, color, order, updated, learningArea: { kind: 'subject', parentId: yearId } });
        const migrated = { ...topic, updated, learningArea: { kind: 'topic', parentId: subjectId } };
        byId.set(topic.id, migrated);
        store.put(migrated);
      }
      // Keep old topic IDs as redirects for backups and late sync changes from
      // earlier clients. They are no longer part of the learning-area tree.
      const subjects = [...byId.values()];
      if (!subjects.some((entry) => entry.learningArea?.kind === 'topic')) return subjects;
      const target = (id) => {
        const topic = byId.get(id);
        if (topic?.learningArea?.kind !== 'topic') return;
        const subjectId = topic.learningArea.parentId;
        if (byId.get(subjectId)?.learningArea?.kind === 'subject') {
          return { subjectId, formerTopic: { id: topic.id, name: topic.name } };
        }
      };
      for (const entry of byId.values()) {
        if (entry.learningArea?.kind !== 'material') continue;
        const assignment = target(entry.learningArea.parentId);
        if (!assignment) continue;
        const migrated = {
          ...entry, updated: Math.max(Date.now(), (entry.updated || 0) + 1),
          learningArea: { ...entry.learningArea, parentId: assignment.subjectId, formerTopic: assignment.formerTopic },
        };
        byId.set(entry.id, migrated);
        store.put(migrated);
      }
      const notes = tx.objectStore('notes');
      const request = notes.getAll();
      request.onsuccess = () => {
        for (const note of request.result) {
          const assignment = target(note.subjectId);
          if (!assignment) continue;
          notes.put({
            ...note, ...assignment, bodyRev: note.bodyRev || note.updated,
            updated: Math.max(Date.now(), (note.updated || 0) + 1),
          });
        }
      };
      return [...byId.values()];
    }, ['notes']);
  },
  async saveLearningNode(entry, edit = false) {
    return changeSubjects((entries, store) => {
      const byId = new Map(entries.map((item) => [item.id, item]));
      const current = byId.get(entry.id);
      if (edit ? !current?.learningArea?.kind : current) throw new Error('Lernbereich wurde zwischenzeitlich geändert.');
      const node = { ...(current || entry).learningArea };
      if (!node.kind) throw new Error('Der Eintrag ist ungültig.');
      let ancestor = node;
      while (ancestor.parentId !== null) {
        const parent = byId.get(ancestor.parentId)?.learningArea;
        if (!parent || LEARNING_CHILD[parent.kind] !== ancestor.kind) break;
        ancestor = parent;
      }
      const name = entry.name.trim();
      if (ancestor.kind !== 'year' || ancestor.parentId !== null || !name) {
        throw new Error('Der Name oder der übergeordnete Eintrag ist ungültig.');
      }
      if (node.kind === 'material') {
        const category = entry.learningArea?.category;
        if (!MATERIAL_CATEGORIES.includes(category)) throw new Error('Die Kategorie ist ungültig.');
        node.category = category;
      }
      const saved = {
        ...(current || entry), name, learningArea: node, updated: Math.max(Date.now(), (current?.updated || 0) + 1),
      };
      store.put(saved);
      return saved;
    });
  },
  async restoreSubjects(entries) {
    return subjectTransaction((subjects, tx, read) => {
      const tombstones = tx.objectStore('tombstones');
      for (const entry of entries) {
        read(subjects.get(entry.id), (current) => {
          if (current) return;
          const key = 'subject:' + entry.id;
          read(tombstones.get(key), (tombstone) => {
            const updated = Math.max(Date.now(), (entry.updated || 0) + 1, (tombstone?.updated || 0) + 1);
            subjects.put({ ...entry, updated, syncedUpdated: undefined });
            if (tombstone) tombstones.delete(key);
          });
        });
      }
    }, ['tombstones']);
  },
  async applySubjectChange(change) {
    return subjectTransaction((subjects, tx, read) => {
      const tombstones = tx.objectStore('tombstones');
      read(tombstones.get('subject:' + change.id), (pending) => {
        if (pending) {
          if (change.updated >= pending.updated) tombstones.put({ ...pending, updated: change.updated + 1 });
          return false;
        }
        read(subjects.get(change.id), (local) => {
          if (local?.updated > change.updated) return false;
          if (change.deleted) {
            if (local) subjects.delete(change.id);
            return !!local;
          }
          if (local?.syncedUpdated === change.updated) return false;
          subjects.put({ ...change.data, id: change.id, updated: change.updated, syncedUpdated: change.updated });
          return true;
        });
      });
    }, ['tombstones']);
  },
  async acknowledgeSubject(change) {
    return subjectTransaction((subjects, tx, read) => {
      if (change.deleted) {
        const tombstones = tx.objectStore('tombstones');
        const key = 'subject:' + change.id;
        read(tombstones.get(key), (pending) => {
          if (pending?.updated === change.updated) tombstones.delete(key);
        });
      } else {
        read(subjects.get(change.id), (local) => {
          if (local && (local.updated || 1) === change.updated) subjects.put({ ...local, syncedUpdated: change.updated });
        });
      }
    }, ['tombstones']);
  },
  async removeSubject(id) {
    return changeSubjects((entries, subjects, tx) => {
      const ids = new Set([id]);
      const children = new Map();
      for (const entry of entries) {
        const parentId = entry.learningArea?.parentId;
        if (!parentId) continue;
        const siblings = children.get(parentId) || [];
        siblings.push(entry.id);
        children.set(parentId, siblings);
      }
      // Set iteration includes descendants added during the walk.
      for (const parentId of ids) for (const childId of children.get(parentId) || []) ids.add(childId);
      const now = Date.now();
      const byId = new Map(entries.map((entry) => [entry.id, entry]));
      const tombstones = tx.objectStore('tombstones');
      for (const itemId of ids) {
        const entry = byId.get(itemId);
        if (!entry) continue;
        subjects.delete(itemId);
        tombstones.put({ id: 'subject:' + itemId, kind: 'subject', itemId, updated: Math.max(now, (entry.updated || 0) + 1) });
      }
      const notes = tx.objectStore('notes');
      const request = notes.getAll();
      request.onsuccess = () => {
        for (const note of request.result) {
          if (ids.has(note.subjectId)) notes.put({
            ...note, subjectId: null, updated: Math.max(now, (note.updated || 0) + 1), bodyRev: note.bodyRev || note.updated,
          });
        }
      };
    }, ['notes', 'tombstones']);
  },
  async keys(name) { return wrap((await store(name)).getAllKeys()); },
  async clear(name) { return wrap((await store(name, 'readwrite')).clear()); },
};

// Ask the browser not to evict our data (important on iOS Safari).
export async function requestPersistence() {
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch {}
}

// ---- assets -------------------------------------------------------------

const urlCache = new Map();
let remoteFetch = null;
export function setRemoteAssetFetcher(fn) { remoteFetch = fn; }

export async function putAsset(id, blob) {
  await db.put('assets', { id, blob, type: blob.type, size: blob.size });
  return id;
}

export async function getAssetBlob(id) {
  const a = await db.get('assets', id);
  if (a) return a.blob;
  if (remoteFetch) {
    const blob = await remoteFetch(id).catch(() => null);
    if (blob) { await putAsset(id, blob); return blob; }
  }
  return null;
}

export async function assetURL(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const blob = await getAssetBlob(id);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(id, url);
  return url;
}

export function noteAssetIds(body) {
  const ids = new Set();
  for (const p of body.pages || []) {
    if (p.bg) ids.add(p.bg);
    for (const it of p.items || []) if (it.asset) ids.add(it.asset);
  }
  for (const r of body.recordings || []) ids.add(r.asset);
  return ids;
}

// Remove assets no longer referenced by any note (fonts are kept).
export async function collectGarbage() {
  const bodies = await db.all('bodies');
  const used = new Set();
  for (const b of bodies) noteAssetIds(b).forEach((i) => used.add(i));
  for (const id of await db.keys('assets')) if (!used.has(id) && !String(id).startsWith('font_')) await db.del('assets', id);
}
