import { h, toast } from './util.js';
import { db } from './db.js';
import { localChanged } from './notes.js';
import { dialog } from './ui.js';
import { availableTags, tagKey } from './tags.js';

export function tagChips(tags, remove) {
  if (!tags.length) return null;
  return h('ul', { class: 'tag-chips', 'aria-label': 'Tags', lang: 'de' },
    tags.map((tag) => h('li', { class: 'tag-chip' }, tag.name, remove
      ? h('button', { type: 'button', 'aria-label': 'Tag entfernen: ' + tag.name,
        onClick: () => remove(tag) }, '×') : null)));
}

export function tagPicker(tags, ids = []) {
  const available = [...tags.values()];
  let selected = ids.map((id) => tags.get(id)).filter(Boolean);
  const assigned = h('div');
  const existing = h('select', { class: 'input', 'aria-label': 'Vorhandenen Tag auswählen',
    onChange: () => { if (existing.value) add(tags.get(existing.value)); } });
  const input = h('input', { class: 'input', type: 'text', 'aria-label': 'Neuer Tag', placeholder: 'Neuer Tag',
    onKeydown: (e) => {
      if (e.key === 'Enter' && !e.isComposing && input.value.trim()) {
        e.preventDefault();
        addName();
      }
    } });

  function render() {
    const unassigned = available.filter((tag) => !selected.includes(tag));
    existing.replaceChildren(
      h('option', { value: '' }, unassigned.length ? 'Vorhandenen Tag auswählen' : 'Keine weiteren Tags vorhanden'),
      ...unassigned.map((tag) => h('option', { value: tag.id }, tag.name)));
    existing.disabled = !unassigned.length;
    assigned.replaceChildren();
    const chips = tagChips(selected, (tag) => {
      selected = selected.filter((item) => item !== tag);
      render();
      input.focus();
    });
    if (chips) assigned.append(chips);
  }

  function add(tag) {
    if (tag && !selected.includes(tag)) selected.push(tag);
    render();
  }

  function addName() {
    const name = input.value.trim();
    const key = tagKey(name);
    if (!key) return;
    if (!selected.some((tag) => tagKey(tag.name) === key)) {
      add(available.find((tag) => tagKey(tag.name) === key) || { name, newTag: true });
    }
    input.value = '';
  }

  render();
  return {
    el: h('fieldset', { class: 'tag-picker' }, h('legend', {}, 'Tags'), assigned, existing,
      h('div', { class: 'row' }, input, h('button', { class: 'btn', type: 'button',
        onClick: () => { addName(); input.focus(); } }, 'Hinzufügen'))),
    selection() { addName(); return selected; },
  };
}

export async function editNoteTags(id) {
  const title = 'Tags bearbeiten';
  try {
    const [note, entries] = await Promise.all([db.get('notes', id), db.all('tags')]);
    if (!note || note.trashed) throw new Error('Die Notiz ist nicht mehr verfügbar.');
    const tags = new Map(availableTags(entries).map((tag) => [tag.id, tag]));
    const selection = await dialog((box, done) => {
      box.lang = 'de';
      box.setAttribute('aria-label', title);
      const picker = tagPicker(tags, note.tagIds);
      box.append(h('h3', {}, title), h('form', {
        onSubmit: (e) => { e.preventDefault(); done(picker.selection()); },
        onKeydown: (e) => { if (e.key === 'Escape') done(null); },
      }, picker.el, h('div', { class: 'dialog-actions' },
        h('button', { class: 'btn', type: 'button', onClick: () => done(null) }, 'Abbrechen'),
        h('button', { class: 'btn primary', type: 'submit' }, 'Speichern'))));
    });
    if (!selection) return false;
    await db.saveNoteTags(id, selection);
    localChanged();
    return true;
  } catch (error) {
    toast(error.message || 'Die Tags konnten nicht gespeichert werden.');
    return false;
  }
}
