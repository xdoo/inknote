import { capturePageImage, preparePageImage } from './notes.js';
import { sheet } from './ui.js';
import { h, pickCameraPhotos } from './util.js';

function cameraError(error) {
  switch (error.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Kamerazugriff verweigert. Erlaube den Zugriff in den Website-Einstellungen.';
    case 'NotFoundError':
      return 'Keine Kamera gefunden. Prüfe, ob eine Kamera verfügbar ist.';
    default:
      return 'Kamera nicht verfügbar. Prüfe, ob eine andere App die Kamera verwendet.';
  }
}

function stop(stream) {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

export function captureMaterialPhotos(trigger, materialName) {
  return new Promise((resolve) => {
    const confirmed = [];
    let draft;
    let previewURL;
    let stream;
    let closed = false;
    let accepted = false;
    let busy = false;
    let failure = '';
    const title = 'Kameraaufnahme';
    const video = h('video', { autoplay: true, playsinline: true, 'aria-label': 'Livebild der Kamera' });
    video.muted = true;
    const preview = h('img', { alt: 'Vorschau der Aufnahme', hidden: true });
    const status = h('p', { class: 'muted', role: 'status' }, 'Kamera wird geöffnet …');
    const count = h('span', { class: 'muted', role: 'status' });
    const action = (label, onClick, className = 'btn') => h('button', { type: 'button', class: className, onClick }, label);
    const cancel = action('Abbrechen', () => camera.close());
    const take = action('Foto aufnehmen', () => makeDraft(() => capturePageImage(video)), 'btn primary');
    const native = action('Gerätekamera öffnen', () => makeDraft(async () => {
      const [file] = await pickCameraPhotos();
      if (file) return (await preparePageImage(file)).blob;
    }));
    const retake = action('Erneut aufnehmen', () => clearDraft());
    const keep = action('Seite bestätigen', () => {
      confirmed.push(draft);
      clearDraft();
    }, 'btn primary');
    const finish = action('Bilder übernehmen', () => {
      if (finish.disabled) return;
      accepted = true;
      camera.close();
    }, 'btn primary');

    const library = trigger.closest('.library');
    if (library) library.inert = true;
    const camera = sheet(h('div', { class: 'material-camera', lang: 'de' },
      h('header', {}, h('h2', {}, title), h('p', { class: 'muted' }, materialName)),
      h('div', { class: 'material-camera-stage' }, video, preview),
      h('footer', {}, status,
        h('div', { class: 'row wrap' }, take, native, retake, keep),
        h('div', { class: 'row wrap' }, count, h('span', { class: 'grow' }), cancel, finish))),
    { onClose: () => {
      closed = true;
      window.removeEventListener('pagehide', camera.close);
      stop(stream);
      video.srcObject = null;
      if (previewURL) URL.revokeObjectURL(previewURL);
      if (library) library.inert = false;
      trigger.focus();
      resolve(accepted ? confirmed : []);
    } });
    camera.el.setAttribute('aria-label', title);
    camera.el.setAttribute('aria-modal', 'true');
    window.addEventListener('pagehide', camera.close, { once: true });
    video.addEventListener('loadeddata', update);
    update();
    cancel.focus();
    start();

    function update() {
      const ready = stream && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
      const reviewing = Boolean(draft);
      take.hidden = reviewing;
      take.disabled = busy || !ready || !!failure;
      native.hidden = !failure || reviewing;
      native.disabled = busy;
      retake.hidden = keep.hidden = !reviewing;
      finish.disabled = busy || reviewing || !confirmed.length;
      preview.hidden = !reviewing;
      video.hidden = !!failure;
      video.setAttribute('aria-hidden', String(reviewing));
      count.textContent = confirmed.length === 1 ? '1 Seite bestätigt' : confirmed.length + ' Seiten bestätigt';
      if (ready && !failure && status.textContent === 'Kamera wird geöffnet …') status.textContent = '';
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        fail(window.isSecureContext ? 'Dieser Browser unterstützt keine Live-Kamera.'
          : 'Die Live-Kamera benötigt eine sichere Verbindung (HTTPS).');
        return;
      }
      try {
        const opened = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
        });
        if (closed) { stop(opened); return; }
        stream = opened;
        for (const track of stream.getVideoTracks()) {
          track.addEventListener('ended', () => {
            if (!closed) fail('Die Verbindung zur Kamera wurde unterbrochen.');
          }, { once: true });
        }
        video.srcObject = stream;
        await video.play();
        if (!closed) update();
      } catch (error) {
        if (!closed) fail(cameraError(error));
      }
    }

    function fail(message) {
      failure = message;
      status.textContent = message;
      stop(stream);
      stream = null;
      video.srcObject = null;
      update();
    }

    async function makeDraft(loadPhoto) {
      if (busy || draft) return;
      busy = true;
      status.textContent = 'Aufnahme wird vorbereitet …';
      update();
      try {
        const blob = await loadPhoto();
        if (closed) return;
        if (blob) {
          draft = blob;
          previewURL = URL.createObjectURL(blob);
          preview.src = previewURL;
        }
        status.textContent = draft ? 'Prüfe die Aufnahme und bestätige die Seite.' : failure;
      } catch {
        if (!closed) status.textContent = 'Die Aufnahme konnte nicht geöffnet werden. Versuche es erneut.';
      } finally {
        if (!closed) {
          busy = false;
          update();
          if (draft) keep.focus();
          else (failure ? native : take).focus();
        }
      }
    }

    function clearDraft() {
      draft = null;
      preview.removeAttribute('src');
      URL.revokeObjectURL(previewURL);
      previewURL = null;
      status.textContent = failure;
      update();
      (failure ? native : take).focus();
    }
  });
}
