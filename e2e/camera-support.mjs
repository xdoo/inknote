import { button, expect } from './support.mjs';

export const cameraDialog = (page) => page.getByRole('dialog', { name: 'Kameraaufnahme' });

export async function mockCamera(page, browserName, { error, wait = false } = {}) {
  await page.addInitScript(({ error, wait, stubPlayback }) => {
    let grant;
    const permission = wait ? new Promise((resolve) => { grant = resolve; }) : Promise.resolve();
    const camera = window.testCamera = { grant, streams: [] };
    const source = document.createElement('canvas');
    source.width = 120;
    source.height = 80;
    const context = source.getContext('2d');
    camera.draw = (color) => {
      context.fillStyle = color;
      context.fillRect(0, 0, source.width, source.height);
    };
    camera.draw('red');

    // Linux WebKit crashes when drawing a video frame to canvas. Substitute
    // the camera canvas only for the test stream while retaining real tracks,
    // canvas encoding and image decoding.
    if (stubPlayback) {
      const media = HTMLMediaElement.prototype;
      const nativeSource = Object.getOwnPropertyDescriptor(media, 'srcObject');
      const nativePlay = media.play;
      const drawImage = CanvasRenderingContext2D.prototype.drawImage;
      const videos = new WeakMap();
      Object.defineProperty(HTMLVideoElement.prototype, 'srcObject', {
        get() { return videos.get(this) ?? nativeSource.get.call(this); },
        set(stream) {
          if (!camera.streams.includes(stream) && !videos.has(this)) {
            nativeSource.set.call(this, stream);
            return;
          }
          videos.set(this, stream);
          Object.defineProperties(this, {
            readyState: { configurable: true, value: stream ? 4 : 0 },
            videoWidth: { configurable: true, value: stream ? source.width : 0 },
            videoHeight: { configurable: true, value: stream ? source.height : 0 },
          });
        },
      });
      media.play = function () {
        return videos.get(this) ? Promise.resolve() : nativePlay.call(this);
      };
      CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
        return drawImage.call(this, videos.get(image) ? source : image, ...args);
      };
    }

    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        async getUserMedia(constraints) {
          camera.constraints = constraints;
          await permission;
          if (error) throw new DOMException('Testkamera', error);
          const stream = source.captureStream(20);
          camera.streams.push(stream);
          return stream;
        },
      },
    });
  }, { error, wait, stubPlayback: browserName === 'webkit' });
}

export async function cameraPage(page, color, act = (target) => target.click()) {
  const dialog = cameraDialog(page);
  const video = dialog.locator('video');
  await expect.poll(async () => {
    await page.evaluate((color) => window.testCamera.draw(color), color);
    return imageColor(video);
  }).toBe(color);
  await expect(button(dialog, 'Foto aufnehmen')).toBeEnabled();
  await act(button(dialog, 'Foto aufnehmen'));
  const preview = dialog.getByRole('img', { name: 'Vorschau der Aufnahme' });
  await expect(preview).toHaveJSProperty('naturalWidth', 120);
  return preview;
}

export async function imageColor(locator) {
  return locator.evaluate((image) => {
    if (image instanceof HTMLVideoElement && image.readyState < 2) return null;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d');
    context.drawImage(image, 0, 0, 1, 1);
    const pixel = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    const strongest = Math.max(...pixel);
    const channel = pixel.indexOf(strongest);
    return strongest >= 90 && pixel.every((value, i) => i === channel || strongest - value >= 65)
      ? ['red', 'green', 'blue'][channel] : null;
  });
}

export async function addCameraImage(page, card, color) {
  await button(card, 'Kamera öffnen').click();
  await cameraPage(page, color);
  const dialog = cameraDialog(page);
  await button(dialog, 'Seite bestätigen').click();
  await button(dialog, 'Bilder übernehmen').click();
  await expect(dialog).toBeHidden();
  await expect(button(card, 'Kamera öffnen')).toBeEnabled();
}
