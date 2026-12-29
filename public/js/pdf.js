// PDF import (via the bundled pdf.js, loaded on demand) and a tiny PDF writer for export.

const PDFJS = new URL('../vendor/pdfjs/', import.meta.url).href;
let pdfjsPromise;

function loadPdfJs() {
  if (pdfjsPromise) return pdfjsPromise;
  pdfjsPromise = new Promise((resolve, reject) => {
    if (window.pdfjsLib) return resolve(window.pdfjsLib);
    const s = document.createElement('script');
    s.src = PDFJS + 'pdf.min.js';
    s.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
      resolve(window.pdfjsLib);
    };
    s.onerror = () => { pdfjsPromise = null; reject(new Error('Could not load the PDF reader.')); };
    document.head.append(s);
  });
  return pdfjsPromise;
}

// Keep one PDF open for previews and the final render of selected pages.
export async function withPDF(file, usePDF) {
  const lib = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = lib.getDocument({ data, isEvalSupported: false });
  try {
    const pdf = await task.promise;
    return await usePDF({
      pageCount: pdf.numPages,
      renderPage: (number, maxSide) => renderPDFPage(pdf, number, maxSide),
    });
  } finally {
    await task.destroy();
  }
}

async function renderPDFPage(pdf, number, maxSide) {
  const page = await pdf.getPage(number);
  const canvas = document.createElement('canvas');
  try {
    const base = page.getViewport({ scale: 96 / 72 });
    // Preserve the note import's width target and limit the longest side when requested.
    const scale = Math.min(3, 1700 / base.width, maxSide / Math.max(base.width, base.height)) * (96 / 72);
    const viewport = page.getViewport({ scale });
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    if (!blob) throw new Error('Could not render the PDF page.');
    return { blob, w: Math.round(base.width), h: Math.round(base.height) };
  } finally {
    canvas.width = canvas.height = 0;
    page.cleanup();
  }
}

// Returns [{ blob, w, h }] where w/h are page size in CSS px (96 dpi).
export function importPDF(file, onProgress) {
  return withPDF(file, async ({ pageCount, renderPage }) => {
    const pages = [];
    for (let number = 1; number <= pageCount; number++) {
      pages.push(await renderPage(number, Infinity));
      onProgress?.(number, pageCount);
    }
    return pages;
  });
}

// pages: [{ jpeg: Uint8Array, iw, ih, w, h }] – w/h in PDF points.
export function buildPDF(pages) {
  const enc = new TextEncoder();
  const chunks = [];
  let offset = 0;
  const offsets = [];
  const push = (d) => { const b = typeof d === 'string' ? enc.encode(d) : d; chunks.push(b); offset += b.length; };
  const obj = (n, body) => { offsets[n] = offset; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };

  push('%PDF-1.4\n%âãÏÓ\n');
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`));
  pages.forEach((p, i) => {
    const pn = 3 + i * 3, cn = pn + 1, im = pn + 2;
    const W = p.w.toFixed(2), H = p.h.toFixed(2);
    obj(pn, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${cn} 0 R >>`));
    const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(cn, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    obj(im, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.iw} /Height ${p.ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      push(p.jpeg);
      push('\nendstream');
    });
  });
  const n = 3 + pages.length * 3;
  const xref = offset;
  let x = `xref\n0 ${n}\n0000000000 65535 f \n`;
  for (let i = 1; i < n; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  push(x);
  push(`trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks, { type: 'application/pdf' });
}
