import { assetURL } from './db.js';
import { icons } from './icons.js';
import { materialImageIds } from './learning.js';
import { preparePageImage, saveMaterialImages } from './notes.js';
import { sheet } from './ui.js';
import { h, pickFile, toast, uid } from './util.js';

function imageAction(icon, label, onClick) {
  return h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, html: icons[icon], onClick });
}

function imagePreview(material, ids, index, trigger) {
  const title = h('strong', { class: 'grow' }, material.name);
  const position = h('span', { class: 'muted', 'aria-live': 'polite' });
  const image = h('img');
  const status = h('p', { class: 'muted', role: 'status' });
  const viewport = h('div', { class: 'material-image-viewport', tabindex: '0' }, image, status);
  const previous = imageAction('nLeft', 'Vorheriges Bild', () => go(-1));
  const next = imageAction('nRight', 'Nächstes Bild', () => go(1));
  const zoom = h('button', { class: 'btn', type: 'button', 'aria-pressed': 'false',
    onClick: () => setZoom(!viewport.classList.contains('enlarged')),
  }, 'Vergrößern');
  const close = imageAction('close', 'Bildansicht schließen', () => preview.close());
  const library = trigger.closest('.library');
  if (library) library.inert = true;
  const preview = sheet(h('div', { class: 'material-image-preview', lang: 'de', onKeydown: (event) => {
    if (event.target === viewport && viewport.classList.contains('enlarged')) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      go(event.key === 'ArrowLeft' ? -1 : 1);
    }
  } },
  h('div', { class: 'row wrap material-image-toolbar' }, title, position, zoom, close),
  h('div', { class: 'material-image-stage' }, previous, viewport, next)),
  { onClose: () => {
    if (library) library.inert = false;
    trigger.focus();
  } });
  preview.el.setAttribute('aria-label', 'Bildansicht: ' + material.name);
  preview.el.setAttribute('aria-modal', 'true');
  close.focus();

  let start;
  viewport.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' && !viewport.classList.contains('enlarged')) {
      start = { x: event.clientX, y: event.clientY, id: event.pointerId };
    }
  });
  viewport.addEventListener('pointercancel', () => { start = null; });
  viewport.addEventListener('pointerup', (event) => {
    if (start?.id !== event.pointerId) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    start = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
  });

  function setZoom(enlarged) {
    viewport.classList.toggle('enlarged', enlarged);
    zoom.textContent = enlarged ? 'Einpassen' : 'Vergrößern';
    zoom.setAttribute('aria-pressed', String(enlarged));
    if (!enlarged) viewport.scrollTo(0, 0);
  }
  function go(delta) {
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    const focused = document.activeElement;
    index = target;
    show();
    if (focused?.disabled) viewport.focus();
  }
  async function show() {
    const id = ids[index];
    image.removeAttribute('src');
    image.alt = 'Bild ' + (index + 1);
    position.textContent = (index + 1) + ' von ' + ids.length;
    previous.disabled = index === 0;
    next.disabled = index === ids.length - 1;
    zoom.disabled = true;
    setZoom(false);
    status.textContent = 'Bild wird geladen …';
    const url = await assetURL(id).catch(() => null);
    if (id !== ids[index] || !viewport.isConnected) return;
    if (url) {
      image.onload = () => { status.textContent = ''; zoom.disabled = false; };
      image.onerror = () => { status.textContent = 'Bild nicht verfügbar'; };
      image.src = url;
    } else status.textContent = 'Bild nicht verfügbar';
  }
  show();
}

export function attachMaterialGallery(card, material, { options, refresh }) {
  let ids = materialImageIds(material);
  const picked = new Set();
  let selecting = false;
  let busy = false;
  const grid = h('div', { class: 'grid material-image-grid', 'aria-label': 'Bilder für ' + material.name });
  const controls = h('div', { class: 'row wrap material-image-controls' });
  const confirmation = h('div', { class: 'row wrap material-image-controls', hidden: true });
  const status = h('p', { class: 'muted material-image-status', role: 'status' });
  const add = h('button', { class: 'btn material-image-add', type: 'button', onClick: chooseFiles }, 'Bilder hinzufügen');
  card.append(controls, confirmation, grid, add, status);

  function renderSelection() {
    controls.hidden = !selecting || !confirmation.hidden;
    const allPicked = ids.length === picked.size;
    for (const cell of grid.children) {
      const open = cell.querySelector('.card-open');
      const selected = picked.has(cell.dataset.imageId);
      cell.classList.toggle('picked', selected);
      cell.querySelector('.pick-mark').hidden = !selecting;
      const label = 'Bild ' + (Number(cell.dataset.index) + 1);
      open.disabled = !confirmation.hidden;
      open.setAttribute('aria-label', label + (selecting ? ' auswählen' : ' öffnen'));
      if (selecting) open.setAttribute('aria-pressed', String(selected));
      else open.removeAttribute('aria-pressed');
      const handle = cell.querySelector('.material-image-grip');
      if (handle) handle.hidden = selecting;
    }
    count.textContent = picked.size ? picked.size + ' ausgewählt' : 'Bilder auswählen';
    selectAll.textContent = allPicked ? 'Auswahl aufheben' : 'Alle auswählen';
    remove.disabled = busy || !picked.size;
  }
  const count = h('span', { class: 'grow', role: 'status' });
  const selectAll = h('button', { class: 'btn', type: 'button', onClick: () => {
    if (ids.length === picked.size) picked.clear();
    else ids.forEach((id) => picked.add(id));
    renderSelection();
  } });
  const remove = imageAction('trash', 'Ausgewählte Bilder löschen', () => {
    question.textContent = picked.size === 1 ? 'Bild löschen?' : picked.size + ' Bilder löschen?';
    confirmation.hidden = false;
    renderSelection();
    cancel.focus();
  });
  const done = imageAction('close', 'Auswahl beenden', () => {
    exitSelection();
    options.focus();
  });
  const question = h('span', { class: 'grow' });
  const cancel = h('button', { class: 'btn', type: 'button', onClick: () => {
    confirmation.hidden = true;
    renderSelection();
    remove.focus();
  } }, 'Abbrechen');
  const confirm = h('button', { class: 'btn primary danger', type: 'button', onClick: deleteSelection }, 'Löschen');
  controls.append(count, selectAll, remove, done);
  confirmation.append(question, cancel, confirm);

  function exitSelection() {
    selecting = false;
    confirmation.hidden = true;
    picked.clear();
    renderSelection();
  }

  function render() {
    add.hidden = !!ids.length;
    grid.replaceChildren(...ids.map((id, index) => {
      const label = 'Bild ' + (index + 1);
      const thumb = h('div', { class: 'thumb' }, h('div', { class: 'thumb-blank' }));
      const open = h('button', { type: 'button', class: 'card-open', onClick: () => {
        if (!selecting) { imagePreview(material, ids, index, open); return; }
        if (picked.has(id)) picked.delete(id); else picked.add(id);
        renderSelection();
      } }, h('span', { class: 'pick-mark', html: icons.check, 'aria-hidden': 'true' }), thumb);
      const cell = h('div', { class: 'card material-image-card', 'data-image-id': id, 'data-index': index }, open);
      if (ids.length > 1) {
        const grip = h('button', { class: 'icon-btn material-image-grip', type: 'button',
          'aria-label': label + ' verschieben', title: 'Ziehen oder mit Pfeiltasten verschieben', html: icons.move,
        });
        cell.append(grip);
        bindReorder(grip, cell, grid, (target) => reorder(index, target), () => busy || selecting);
      }
      assetURL(id).then((source) => {
        if (!source) throw new Error();
        thumb.replaceChildren(h('img', { src: source, alt: '', loading: 'lazy', draggable: 'false' }));
      }).catch(() => thumb.replaceChildren(h('span', { class: 'material-image-missing muted' }, 'Nicht verfügbar')));
      return cell;
    }));
    renderSelection();
  }

  async function save(nextIds, blobs = []) {
    const saved = await saveMaterialImages(material.id, { ids: nextIds, previousIds: ids, blobs });
    Object.assign(material, saved);
    ids = materialImageIds(saved);
    if (!card.isConnected) await refresh();
  }

  function setBusy(value) {
    busy = value;
    card.setAttribute('aria-busy', String(value));
    add.disabled = value;
    confirm.disabled = value;
    cancel.disabled = value;
    remove.disabled = value || !picked.size;
  }

  async function change(operation) {
    if (busy) return;
    setBusy(true);
    try {
      await operation();
    } catch (error) {
      toast(error.message || 'Die Änderung konnte nicht gespeichert werden.');
      await refresh();
    } finally { setBusy(false); }
  }

  function chooseFiles() {
    return change(async () => importFiles(await pickFile('image/*', true)));
  }

  async function importFiles(files) {
    if (!files.length) return;
    status.textContent = 'Bilder werden importiert …';
    const blobs = [];
    let failed = 0;
    try {
      for (const file of files) {
        try {
          if (file.type && !file.type.startsWith('image/')) throw new Error();
          const { blob } = await preparePageImage(file);
          blobs.push(['material_' + uid(), blob]);
        } catch { failed++; }
      }
      if (blobs.length) {
        await save([...ids, ...blobs.map(([id]) => id)], blobs);
        render();
        if (document.activeElement === document.body) options.focus();
      }
    } finally {
      status.textContent = failed === 1 ? 'Ein Bild konnte nicht geöffnet werden.'
        : failed ? failed + ' Dateien konnten nicht als Bild geöffnet werden.' : '';
    }
  }

  function deleteSelection() {
    return change(async () => {
      await save(ids.filter((id) => !picked.has(id)));
      exitSelection();
      render();
      options.focus();
    });
  }

  function reorder(from, to) {
    if (from === to || to < 0 || to >= ids.length) return;
    return change(async () => {
      const reordered = [...ids];
      const [moved] = reordered.splice(from, 1);
      reordered.splice(to, 0, moved);
      await save(reordered);
      render();
      grid.children[to].querySelector('.material-image-grip')?.focus({ preventScroll: true });
    });
  }

  let dragDepth = 0;
  const hasFiles = (event) => event.dataTransfer?.types.includes('Files');
  card.addEventListener('dragenter', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth++;
    card.classList.toggle('file-drop', !busy);
  });
  card.addEventListener('dragover', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
  });
  card.addEventListener('dragleave', (event) => {
    if (hasFiles(event) && --dragDepth <= 0) {
      dragDepth = 0;
      card.classList.remove('file-drop');
    }
  });
  card.addEventListener('drop', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepth = 0;
    card.classList.remove('file-drop');
    const files = [...event.dataTransfer.files];
    change(() => importFiles(files));
  });

  render();
  return { actions: () => busy ? [] : [
    { label: 'Bilder hinzufügen', icon: 'upload', onClick: chooseFiles },
    ids.length && !selecting ? { label: 'Bilder auswählen', icon: 'check2', onClick: () => {
      selecting = true;
      renderSelection();
      grid.querySelector('.card-open').focus();
    } } : null,
    '-',
  ] };
}

function bindReorder(grip, cell, grid, reorder, unavailable) {
  let drag;
  const index = Number(cell.dataset.index);
  grip.addEventListener('keydown', (event) => {
    if (unavailable() || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    reorder(index + (event.key === 'ArrowLeft' ? -1 : 1));
  });
  grip.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary || unavailable()) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, scroller: grid.closest('.grid-wrap') };
    grip.setPointerCapture(event.pointerId);
  });
  function updateTarget() {
    const target = document.elementFromPoint(drag.x, drag.y)?.closest('.material-image-card');
    const next = target?.parentElement === grid && target !== cell ? target : null;
    if (next === drag.target) return;
    drag.target?.classList.remove('drop-before', 'drop-after');
    drag.target = next;
    if (next) next.classList.add(Number(next.dataset.index) < index ? 'drop-before' : 'drop-after');
  }
  function scroll() {
    if (!grid.isConnected) { finish(); return; }
    const scroller = drag.scroller;
    const edge = scroller?.getBoundingClientRect();
    if (edge && drag.y >= edge.top - 20 && drag.y <= edge.bottom + 20) {
      if (drag.y < edge.top + 44) scroller.scrollTop -= 12;
      if (drag.y > edge.bottom - 44) scroller.scrollTop += 12;
    }
    updateTarget();
    drag.frame = requestAnimationFrame(scroll);
  }
  grip.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    if (!drag.ghost) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
      drag.ghost = h('div', { class: 'drag-ghost', 'aria-hidden': 'true' }, 'Bild ' + (index + 1));
      document.body.append(drag.ghost);
      cell.classList.add('reordering');
      drag.frame = requestAnimationFrame(scroll);
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.ghost.style.transform = 'translate(' + (drag.x + 12) + 'px, ' + (drag.y + 12) + 'px)';
    updateTarget();
  });
  function finish() {
    if (!drag) return;
    cancelAnimationFrame(drag.frame);
    drag.ghost?.remove();
    drag.target?.classList.remove('drop-before', 'drop-after');
    cell.classList.remove('reordering');
    drag = null;
  }
  grip.addEventListener('pointerup', (event) => {
    if (drag?.id !== event.pointerId) return;
    const target = drag.target;
    finish();
    if (target) reorder(Number(target.dataset.index));
  });
  grip.addEventListener('lostpointercapture', finish);
  grip.addEventListener('pointercancel', finish);
}
