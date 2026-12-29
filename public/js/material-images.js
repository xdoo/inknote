import { assetURL } from './db.js';
import { icons } from './icons.js';
import { materialImageIds } from './learning.js';
import { captureMaterialPhotos } from './material-camera.js';
import { preparePageImage, saveMaterialImages } from './notes.js';
import { withPDF } from './pdf.js';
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

async function selectPDFPages(filename, { pageCount, renderPage }, card, trigger) {
  const title = 'PDF-Seiten auswählen';
  const count = h('span', { class: 'muted', role: 'status' });
  const toggle = h('button', { class: 'btn', type: 'button', onClick: () => {
    const select = entries.some(({ checkbox }) => !checkbox.checked);
    for (const { checkbox } of entries) checkbox.checked = select;
    updateSelection();
  } });
  const cancel = h('button', { class: 'btn', type: 'button', onClick: () => picker.close() }, 'Abbrechen');
  const confirm = h('button', { class: 'btn primary', type: 'button', onClick: () => {
    selected = entries.filter(({ checkbox }) => checkbox.checked).map(({ number }) => number);
    picker.close();
  } }, 'Importieren');
  const entries = Array.from({ length: pageCount }, (_, i) => {
    const number = i + 1;
    const checkbox = h('input', { type: 'checkbox', checked: true, onChange: updateSelection });
    const image = h('img', { alt: '', loading: 'lazy' });
    const tile = h('label', { class: 'material-pdf-page' }, image,
      h('span', { class: 'row' }, checkbox, 'Seite ' + number));
    return { number, checkbox, image, tile };
  });

  function updateSelection() {
    const total = entries.filter(({ checkbox }) => checkbox.checked).length;
    count.textContent = total + ' von ' + pageCount + ' ausgewählt';
    toggle.textContent = total === pageCount ? 'Auswahl aufheben' : 'Alle auswählen';
    confirm.disabled = total === 0;
  }
  updateSelection();

  let finish;
  const selection = new Promise((resolve) => { finish = resolve; });
  let selected = [];
  let closed = false;
  const library = card.closest('.library');
  if (library) library.inert = true;
  const picker = sheet(h('div', { class: 'material-pdf-picker', lang: 'de' },
    h('header', {}, h('h2', {}, title), h('p', { class: 'muted' }, filename)),
    h('div', { class: 'material-pdf-pages' }, entries.map(({ tile }) => tile)),
    h('footer', { class: 'row wrap' }, count, toggle, cancel, confirm)),
  { onClose: () => {
    closed = true;
    if (library) library.inert = false;
    trigger.focus();
    finish(selected);
  } });
  picker.el.setAttribute('aria-label', title);
  picker.el.setAttribute('aria-modal', 'true');
  cancel.focus();

  const urls = [];
  async function renderPreviews() {
    for (const { number, image } of entries) {
      if (closed) break;
      const { blob } = await renderPage(number, 240);
      if (closed) break;
      const url = URL.createObjectURL(blob);
      urls.push(url);
      image.src = url;
    }
  }

  try {
    const [pages] = await Promise.all([selection, renderPreviews()]);
    return pages;
  } finally {
    if (!closed) picker.close();
    for (const url of urls) URL.revokeObjectURL(url);
  }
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
  const add = h('button', { class: 'btn', type: 'button', onClick: chooseFiles }, 'Bilder und PDFs hinzufügen');
  const camera = h('button', { class: 'btn', type: 'button', onClick: takePhotos },
    h('span', { class: 'mi-icon', html: icons.camera, 'aria-hidden': 'true' }), 'Kamera öffnen');
  card.append(controls, confirmation, grid, h('div', { class: 'row wrap material-image-add' }, add, camera), status);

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
      const grip = h('button', { class: 'icon-btn material-image-grip', type: 'button',
        'aria-label': label + (ids.length > 1 ? ' verschieben' : ' zum Löschen ziehen'),
        title: ids.length > 1 ? 'Ziehen zum Verschieben oder Löschen. Mit Pfeiltasten verschieben.' : 'Zum Löschen ziehen.',
        html: icons.move,
      });
      cell.append(grip);
      bindImageDrag(grip, cell, grid, {
        reorder: (target) => reorder(index, target),
        remove: () => deleteImages(new Set([id])),
        unavailable: () => busy || selecting,
      });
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
    add.disabled = camera.disabled = value;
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
    return change(async () => importFiles(await pickFile('image/*,application/pdf,.pdf', true)));
  }

  async function takePhotos() {
    if (busy) return;
    await change(async () => {
      const photos = await captureMaterialPhotos(camera, material.name);
      await appendImages(photos.map((blob) => ['material_' + uid(), blob]));
    });
    if (camera.isConnected) camera.focus();
  }

  async function appendImages(blobs) {
    if (!blobs.length) return;
    await save([...ids, ...blobs.map(([id]) => id)], blobs);
    render();
  }

  async function importPDFFile(file) {
    status.textContent = 'PDF wird geöffnet …';
    return withPDF(file, async (pdf) => {
      const pages = await selectPDFPages(file.name, pdf, card, options);
      const blobs = [];
      for (const [index, page] of pages.entries()) {
        status.textContent = 'PDF-Seiten werden importiert … (' + (index + 1) + ' von ' + pages.length + ')';
        const { blob } = await pdf.renderPage(page, 2000);
        blobs.push(['material_' + uid(), blob]);
      }
      return blobs;
    });
  }

  async function importFiles(files) {
    if (!files.length) return;
    const blobs = [];
    const failed = [];
    try {
      for (const file of files) {
        try {
          if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
            for (const entry of await importPDFFile(file)) blobs.push(entry);
          } else {
            status.textContent = 'Bilder werden importiert …';
            if (file.type && !file.type.startsWith('image/')) throw new Error();
            const { blob } = await preparePageImage(file);
            blobs.push(['material_' + uid(), blob]);
          }
        } catch { failed.push(file.name); }
      }
      if (blobs.length) {
        await appendImages(blobs);
        if (document.activeElement === document.body) options.focus();
      }
    } finally {
      status.textContent = failed.length ? 'Import fehlgeschlagen: ' + failed.join(', ') : '';
    }
  }

  function deleteSelection() {
    return deleteImages(picked);
  }

  function deleteImages(removed) {
    return change(async () => {
      await save(ids.filter((id) => !removed.has(id)));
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
    { label: 'Bilder und PDFs hinzufügen', icon: 'upload', onClick: chooseFiles },
    ids.length && !selecting ? { label: 'Bilder auswählen', icon: 'check2', onClick: () => {
      selecting = true;
      renderSelection();
      grid.querySelector('.card-open').focus();
    } } : null,
    '-',
  ] };
}

function bindImageDrag(grip, cell, grid, { reorder, remove, unavailable }) {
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
    const target = document.elementFromPoint(drag.x, drag.y)?.closest('.material-image-card, .material-image-trash');
    const next = target?.parentElement === grid && target !== cell ? target : null;
    if (next === drag.target) return;
    drag.target?.classList.remove('drop-before', 'drop-after');
    drag.target = next;
    drag.trash.classList.toggle('drop-active', next === drag.trash);
    if (next && next !== drag.trash) next.classList.add(Number(next.dataset.index) < index ? 'drop-before' : 'drop-after');
  }
  function scroll() {
    if (!cell.isConnected || unavailable()) { finish(); return; }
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
      drag.trash = h('div', { class: 'card material-image-trash', 'aria-hidden': 'true' },
        h('div', { class: 'thumb' }, h('span', { html: icons.trash }), 'Löschen'));
      grid.append(drag.trash);
      document.body.append(drag.ghost);
      document.addEventListener('keydown', onEscape);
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
    drag.trash?.remove();
    drag.target?.classList.remove('drop-before', 'drop-after');
    cell.classList.remove('reordering');
    document.removeEventListener('keydown', onEscape);
    const pointerId = drag.id;
    drag = null;
    if (grip.hasPointerCapture(pointerId)) grip.releasePointerCapture(pointerId);
  }
  function onEscape(event) {
    if (event.key === 'Escape') finish();
  }
  grip.addEventListener('pointerup', (event) => {
    if (drag?.id !== event.pointerId) return;
    if (drag.ghost) {
      drag.x = event.clientX;
      drag.y = event.clientY;
      updateTarget();
    }
    const target = drag.target;
    const onTrash = target && target === drag.trash;
    finish();
    if (unavailable()) return;
    if (onTrash) remove();
    else if (target) reorder(Number(target.dataset.index));
  });
  grip.addEventListener('lostpointercapture', finish);
  grip.addEventListener('pointercancel', finish);
}
