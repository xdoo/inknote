import { assetURL } from './db.js';
import { materialImageIds } from './learning.js';
import { preparePageImage } from './notes.js';
import { sheet } from './ui.js';
import { h, pickFile, uid } from './util.js';

function imagePreview(source, label, trigger) {
  const image = h('img', { alt: label });
  const viewport = h('div', { class: 'material-image-viewport', tabindex: '0' }, image);
  const zoom = h('button', { class: 'btn', type: 'button', 'aria-pressed': 'false', onClick: () => {
    const enlarged = viewport.classList.toggle('enlarged');
    zoom.textContent = enlarged ? 'Einpassen' : 'Vergrößern';
    zoom.setAttribute('aria-pressed', String(enlarged));
    if (!enlarged) viewport.scrollTo(0, 0);
  } }, 'Vergrößern');
  const close = h('button', { class: 'btn primary', type: 'button', onClick: () => preview.close() }, 'Schließen');
  const parent = trigger.closest('[role=dialog]');
  parent.inert = true;
  const preview = sheet(h('div', { class: 'material-image-preview', lang: 'de' },
    h('div', { class: 'row wrap material-image-toolbar' }, h('strong', { class: 'grow' }, label), zoom, close), viewport),
  { onClose: () => {
    parent.inert = false;
    trigger.focus();
  } });
  preview.el.setAttribute('aria-label', label);
  image.src = source;
  close.focus();
}

function previewButton(id, index, url) {
  const label = 'Bild ' + (index + 1);
  const status = h('span', { class: 'muted' }, 'Wird geladen …');
  const button = h('button', { class: 'material-image-thumb', type: 'button', 'aria-label': label + ' öffnen',
    onClick: () => imagePreview(image.src, label, button),
  });
  const image = h('img', {
    alt: label,
    onLoad: () => { status.textContent = label; button.disabled = false; },
    onError: unavailable,
  });
  function unavailable() {
    button.disabled = true;
    image.hidden = true;
    status.textContent = label + ' nicht verfügbar';
  }
  button.disabled = true;
  button.append(image, status);
  if (url) image.src = url;
  else assetURL(id).then((source) => { if (source) image.src = source; else unavailable(); }).catch(unavailable);
  return button;
}

export function showMaterialImages(material, trigger) {
  const buttons = materialImageIds(material).map((id, index) => previewButton(id, index));
  const close = h('button', { class: 'btn primary', type: 'button', onClick: () => gallery.close() }, 'Schließen');
  const gallery = sheet(h('div', { class: 'material-image-gallery', lang: 'de' },
    h('div', { class: 'row wrap material-image-toolbar' }, h('strong', { class: 'grow' }, material.name), close),
    h('div', { class: 'material-image-grid' }, buttons)), { onClose: () => trigger.focus() });
  gallery.el.setAttribute('aria-label', material.name);
  close.focus();
}

export function materialImageEditor(existing) {
  const previousIds = materialImageIds(existing);
  const images = previousIds.map((id) => ({ id }));
  const list = h('ol', { class: 'material-image-list' });
  const status = h('p', { class: 'muted', role: 'status' });
  let importing = false, closed = false;
  const add = h('button', { class: 'btn', type: 'button', onClick: async () => {
    const submit = add.form.querySelector('button[type="submit"]');
    importing = true;
    add.disabled = true;
    submit.disabled = true;
    try {
      const files = await pickFile('image/*', true);
      if (closed || !files.length) return;
      status.textContent = 'Bilder werden importiert …';
      let failed = 0;
      for (const file of files) {
        if (closed) return;
        try {
          if (file.type && !file.type.startsWith('image/')) throw new Error();
          const { blob } = await preparePageImage(file);
          if (closed) return;
          images.push({ id: 'material_' + uid(), blob, url: URL.createObjectURL(blob) });
        } catch { failed++; }
      }
      render();
      status.textContent = failed ? (failed === 1 ? 'Ein Bild konnte nicht geöffnet werden.' : failed + ' Bilder konnten nicht geöffnet werden.') : '';
    } finally {
      importing = false;
      add.disabled = false;
      submit.disabled = false;
    }
  } }, 'Bilder hinzufügen');

  function appendImage(index) {
    const { id, url } = images[index];
    const label = 'Bild ' + (index + 1);
    const action = (name, description, onClick, disabled = false) => h('button', {
      class: 'btn', type: 'button', 'aria-label': label + ' ' + description, disabled, onClick,
    }, name);
    list.append(h('li', { class: 'row wrap' }, previewButton(id, index, url),
      h('div', { class: 'row wrap' },
        action('↑', 'nach oben verschieben', () => move(index, index - 1), index === 0),
        action('↓', 'nach unten verschieben', () => move(index, index + 1), index === images.length - 1),
        action('Entfernen', 'entfernen', () => {
          const [image] = images.splice(index, 1);
          if (image.url) URL.revokeObjectURL(image.url);
          render();
          (list.children[Math.min(index, images.length - 1)]?.querySelector('button:not(:disabled)') || add).focus();
        }))));
  }

  function render() {
    list.replaceChildren();
    images.forEach((_, index) => appendImage(index));
  }
  function move(from, to) {
    [images[from], images[to]] = [images[to], images[from]];
    render();
    list.children[to].querySelector('.btn:not(:disabled)').focus();
  }
  render();
  return {
    el: h('fieldset', { class: 'material-image-editor' }, h('legend', {}, 'Bilder'), list, add, status),
    get importing() { return importing; },
    changes() {
      const ids = images.map(({ id }) => id);
      if (ids.length === previousIds.length && ids.every((id, index) => id === previousIds[index])) return undefined;
      return { ids, previousIds, blobs: images.filter(({ blob }) => blob).map(({ id, blob }) => [id, blob]) };
    },
    close() {
      closed = true;
      for (const image of images) if (image.url) URL.revokeObjectURL(image.url);
    },
  };
}
