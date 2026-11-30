import { paintStroke, createHistory } from './mask.js';
import { drawPreview } from './compose.js';

const $ = (id) => document.getElementById(id);

const COLOURS = [
  ['#ffffff', 'bianco'], ['#1b1424', 'scuro'], ['#ff5ea8', 'rosa'],
  ['#8e44d6', 'viola'], ['#4aa8ff', 'azzurro'], ['#ffd24a', 'giallo'],
];
const GRADIENTS = [['#ff9ad5', '#8e5bff', 'rosa e viola'], ['#ffe29f', '#ff719a', 'pesca e rosa']];

function buildSwatches() {
  const box = $('editor-swatches');
  if (box.childElementCount) return;
  const add = (label, attrs, style) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.setAttribute('aria-label', `Sfondo ${label}`);
    b.setAttribute('aria-pressed', 'false');
    Object.entries(attrs).forEach(([k, v]) => b.setAttribute(k, v));
    if (style) b.style.background = style;
    box.append(b);
  };
  add('a scacchiera', { 'data-bg': 'checker' });
  COLOURS.forEach(([c, name]) => add(name, { 'data-color': c }, c));
  GRADIENTS.forEach(([a, b, name]) => add(name, { 'data-from': a, 'data-to': b }, `linear-gradient(135deg, ${a}, ${b})`));
  const pick = document.createElement('label');
  pick.className = 'calm-btn calm-btn--secondary swatch-file';
  pick.innerHTML = 'Scegli un’immagine<input id="editor-bg-file" class="calm-visually-hidden" type="file" accept="image/*">';
  box.append(pick);
}

// Editor del ritaglio: pennello per cancellare e ripristinare, zoom, annulla/ripeti, anteprima su sfondi.
// Risolve con { applied: true, mask } se l'utente applica, altrimenti { applied: false }.
export function openEditor(row, source) {
  return new Promise((resolve) => {
    buildSwatches();
    const dialog = $('editor');
    const canvas = $('editor-canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const view = $('editor-view');
    const stage = $('editor-stage');
    const abort = new AbortController();
    const on = (target, type, fn, opts) => target.addEventListener(type, fn, { signal: abort.signal, ...opts });

    const { width: w, height: h } = row.mask;
    const mask = { width: w, height: h, data: new Uint8ClampedArray(row.mask.data) };
    const history = createHistory(mask);

    // Originale alla risoluzione della maschera; l'alpha di partenza (se già presente) non va mai oltrepassata.
    const work = document.createElement('canvas');
    work.width = w;
    work.height = h;
    const wctx = work.getContext('2d', { willReadFrequently: true });
    wctx.imageSmoothingQuality = 'high';
    wctx.drawImage(source, 0, 0, w, h);
    const img = wctx.getImageData(0, 0, w, h);
    const base = new Uint8ClampedArray(w * h);
    for (let i = 0; i < base.length; i++) base[i] = img.data[i * 4 + 3];
    const cut = document.createElement('canvas');
    cut.width = w;
    cut.height = h;
    const cctx = cut.getContext('2d');
    canvas.width = w;
    canvas.height = h;
    view.style.setProperty('--ar', String(w / h));

    let bg = { type: 'checker' };
    let tool = 'erase';
    let scale = 1;
    let tx = 0;
    let ty = 0;

    const redraw = () => drawPreview(ctx, cut, bg);
    function syncAlpha(x0, y0, x1, y1) {
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = y * w + x;
          img.data[i * 4 + 3] = Math.min(base[i], mask.data[i]);
        }
      }
      cctx.putImageData(img, 0, 0, x0, y0, x1 - x0, y1 - y0);
    }
    const syncAll = () => syncAlpha(0, 0, w, h);

    function applyTransform() {
      const vw = view.clientWidth;
      const vh = view.clientHeight;
      tx = Math.min(0, Math.max(vw - vw * scale, tx));
      ty = Math.min(0, Math.max(vh - vh * scale, ty));
      stage.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    }
    function zoomAt(factor, cx, cy) {
      const next = Math.min(16, Math.max(1, scale * factor));
      const px = (cx - tx) / scale;
      const py = (cy - ty) / scale;
      scale = next;
      tx = cx - px * scale;
      ty = cy - py * scale;
      applyTransform();
    }
    const zoomCentre = (factor) => zoomAt(factor, view.clientWidth / 2, view.clientHeight / 2);

    function updateButtons() {
      $('editor-undo').disabled = !history.canUndo();
      $('editor-redo').disabled = !history.canRedo();
      for (const t of ['erase', 'restore', 'move']) $(`editor-tool-${t}`).setAttribute('aria-pressed', String(tool === t));
    }

    function brush(point) {
      const radius = Number($('editor-size').value);
      paintStroke(mask, { x: point.x, y: point.y, radius, softness: Number($('editor-soft').value) / 100, mode: tool });
      syncAlpha(
        Math.max(0, Math.floor(point.x - radius)), Math.max(0, Math.floor(point.y - radius)),
        Math.min(w, Math.ceil(point.x + radius) + 1), Math.min(h, Math.ceil(point.y + radius) + 1),
      );
      redraw();
    }
    const toImage = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: ((e.clientX - r.left) * w) / r.width, y: ((e.clientY - r.top) * h) / r.height };
    };

    let drawing = false;
    let last = null;
    let pan = null;
    on(canvas, 'pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      if (tool === 'move') { pan = { x: e.clientX, y: e.clientY, tx, ty }; return; }
      drawing = true;
      last = toImage(e);
      brush(last);
    });
    on(canvas, 'pointermove', (e) => {
      if (pan) { tx = pan.tx + e.clientX - pan.x; ty = pan.ty + e.clientY - pan.y; applyTransform(); return; }
      if (!drawing) return;
      const now = toImage(e);
      const step = Math.max(1, Number($('editor-size').value) / 3);
      const dist = Math.hypot(now.x - last.x, now.y - last.y);
      for (let d = step; d < dist; d += step) brush({ x: last.x + ((now.x - last.x) * d) / dist, y: last.y + ((now.y - last.y) * d) / dist });
      brush(now);
      last = now;
    });
    const release = () => {
      pan = null;
      if (!drawing) return;
      drawing = false;
      history.push(mask);
      updateButtons();
    };
    on(canvas, 'pointerup', release);
    on(canvas, 'pointercancel', release);

    on(view, 'wheel', (e) => {
      e.preventDefault();
      const r = view.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.25 : 0.8, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    on($('editor-zoom-in'), 'click', () => zoomCentre(1.5));
    on($('editor-zoom-out'), 'click', () => zoomCentre(1 / 1.5));
    for (const t of ['erase', 'restore', 'move']) on($(`editor-tool-${t}`), 'click', () => { tool = t; updateButtons(); });

    const setMask = (m) => { mask.data.set(m.data); syncAll(); redraw(); };
    on($('editor-undo'), 'click', () => { const m = history.undo(); if (m) setMask(m); updateButtons(); });
    on($('editor-redo'), 'click', () => { const m = history.redo(); if (m) setMask(m); updateButtons(); });

    const swatches = $('editor-swatches');
    const select = (button, next) => {
      swatches.querySelectorAll('.swatch').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      bg = next;
      redraw();
    };
    on(swatches, 'click', (e) => {
      const b = e.target.closest('.swatch');
      if (!b) return;
      if (b.dataset.color) select(b, { type: 'color', value: b.dataset.color });
      else if (b.dataset.from) select(b, { type: 'gradient', from: b.dataset.from, to: b.dataset.to });
      else select(b, { type: 'checker' });
    });
    on($('editor-bg-file'), 'change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try { select(null, { type: 'image', bitmap: await createImageBitmap(file) }); } catch { /* immagine non leggibile: si tiene lo sfondo attuale */ }
      e.target.value = '';
    });

    const finish = (result) => {
      abort.abort();
      dialog.close();
      resolve(result);
    };
    const requestClose = () => (history.canUndo() ? $('confirm-discard').showModal() : finish({ applied: false }));
    on(dialog, 'cancel', (e) => { e.preventDefault(); requestClose(); });
    on($('editor-close'), 'click', requestClose);
    on($('editor-apply'), 'click', () => finish({ applied: true, mask: { width: w, height: h, data: new Uint8ClampedArray(mask.data) } }));
    on($('discard-no'), 'click', () => $('confirm-discard').close());
    on($('discard-yes'), 'click', () => { $('confirm-discard').close(); finish({ applied: false }); });

    syncAll();
    updateButtons();
    swatches.querySelector('[data-bg="checker"]').setAttribute('aria-pressed', 'true');
    scale = 1; tx = 0; ty = 0;
    applyTransform();
    dialog.showModal();
    redraw();
  });
}
