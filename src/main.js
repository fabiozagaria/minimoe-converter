import './calm-theme.css';
import './app.css';
import { decodeToBitmap } from './decode.js';
import { resizeBitmap } from './resize.js';
import { canvasToPng } from './png.js';
import { computeTarget, checkLimits, uniqueOutputName } from './plan.js';
import { zipFiles, zipTooBig } from './zip.js';
import { renderList, downloadBlob } from './ui.js';
import { getSegmenter } from './cutout/segmenter.js';
import { composeCutout, sharpenAlpha } from './cutout/compose.js';
import { resizeMask, coverage } from './cutout/mask.js';
import { openEditor } from './cutout/editor.js';

// Lato lungo massimo della maschera di lavoro (e del pennello).
const MASK_WORK_MAX = 2048;

const $ = (id) => document.getElementById(id);
const rows = [];
let running = false;
let editing = false; // l'editor del ritaglio è aperto (o si sta aprendo)

function currentMode() {
  const mode = $('mode').value;
  return mode === 'width'
    ? { type: 'width', value: Number($('width').value) }
    : { type: 'factor', value: Number(mode) };
}

function limitMessage(mode, limits) {
  if (mode.type === 'width') return `${limits.reason}. Prova con una larghezza massima ${limits.maxWidth} px.`;
  const fit = [4, 3, 2].find((f) => f <= mode.value * limits.maxFactor);
  return fit
    ? `${limits.reason}. Prova con ${fit}x.`
    : `${limits.reason}. Scegli «Larghezza precisa» con al massimo ${limits.maxWidth} px.`;
}

function notify(message) {
  $('notice').textContent = message ?? '';
  $('notice').hidden = !message;
}

function showCutoutNote(message) {
  $('cutout-note').textContent = message ?? '';
  $('cutout-note').hidden = !message;
}

async function prepareSegmenter() {
  const segmenter = getSegmenter();
  const info = await segmenter.plan?.();
  if (info) {
    const mb = Math.round(info.sizeMB);
    showCutoutNote(info.backend === 'webgpu'
      ? `Ritaglio con la scheda grafica (WebGPU). La prima volta scarico il modello (circa ${mb} MB), poi resta salvato nel browser.`
      : `Questo browser non usa la scheda grafica (WebGPU): uso un modello più leggero (WASM), pensato per le persone, quindi su altri soggetti sarà meno preciso. La prima volta scarico circa ${mb} MB, poi resta salvato nel browser.`);
  }
  let fellBack = false;
  segmenter.onFallback?.(() => {
    fellBack = true;
    showCutoutNote('La scheda grafica non ha retto il modello di qualità: passo a quello più leggero (pensato per le persone). La prossima volta partirò direttamente da quello.');
  });
  segmenter.onProgress?.(({ loaded, total }) => {
    if (total) showCutoutNote(`Scarico il modello… ${Math.round((loaded / total) * 100)}%`);
  });
  await segmenter.ready();
  if (info && !fellBack) showCutoutNote('Modello pronto ✨');
  return segmenter;
}

function refresh() {
  const mode = currentMode();
  const modeOk = mode.type === 'factor' || (Number.isFinite(mode.value) && mode.value >= 1);
  $('width-field').hidden = $('mode').value !== 'width';
  $('sharpen-value').textContent = $('sharpen').value;
  const busy = running || editing;
  $('convert').disabled = busy || rows.length === 0 || !modeOk;
  $('clear').disabled = busy || rows.length === 0;
  $('download-all').disabled = busy || !rows.some((r) => r.status === 'done');
  renderList($('list'), rows, (row) => downloadBlob(row.blob, row.outName), editRow);
}

function addFiles(files) {
  notify();
  for (const file of files) rows.push({ file, status: 'pending' });
  refresh();
}

async function maskFor(bitmap, segmenter) {
  const raw = await segmenter.segment(bitmap);
  const k = Math.min(1, MASK_WORK_MAX / Math.max(bitmap.width, bitmap.height));
  return resizeMask(raw, Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
}

// Ritaglio (se richiesto), ingrandimento Lanczos, nitidezza dei bordi e PNG a 300 DPI.
async function buildPng(row, bitmap, target, sharpen, withCutout) {
  let source = bitmap;
  let soft = false;
  try {
    if (withCutout) {
      const cut = await composeCutout(bitmap, row.mask);
      soft = cut.softAlpha;
      source = await createImageBitmap(cut);
      cut.width = cut.height = 0;
    }
    const canvas = await resizeBitmap(source, target, sharpen);
    // Se l'originale aveva già trasparenze morbide (ombre), riaffilare l'alpha le rovinerebbe.
    if (withCutout && !soft) sharpenAlpha(canvas);
    row.blob = await canvasToPng(canvas, 300);
    canvas.width = canvas.height = 0;
    row.width = target.width;
    row.height = target.height;
  } finally {
    if (source !== bitmap) source.close();
  }
}

async function convertOne(row, mode, sharpen, used, segmenter) {
  let bitmap;
  try {
    bitmap = await decodeToBitmap(row.file);
    const target = computeTarget(bitmap.width, bitmap.height, mode);
    const limits = checkLimits(target.width, target.height);
    if (!limits.ok) throw new Error(limitMessage(mode, limits));
    row.mask = row.warn = undefined;
    if (segmenter) {
      row.mask = await maskFor(bitmap, segmenter);
      const share = coverage(row.mask);
      if (share < 0.01 || share > 0.99) row.warn = 'Il ritaglio potrebbe non essere riuscito';
    }
    await buildPng(row, bitmap, target, sharpen, Boolean(segmenter));
    row.outName = uniqueOutputName(row.file.name, used);
    row.cutout = Boolean(segmenter);
    row.review = row.cutout;
    row.status = 'done';
  } catch (err) {
    row.status = 'error';
    row.message = err.message;
    row.blob = row.outName = undefined;
    row.cutout = row.review = false;
  } finally {
    bitmap?.close();
  }
}

// Ritocca: apre l'editor sulla maschera della riga; con Applica rigenera il PNG sul posto (stesso nome).
async function editRow(row) {
  if (running || editing || !row.mask) return;
  editing = true;
  refresh();
  let bitmap;
  let rebuilding = false;
  try {
    bitmap = await decodeToBitmap(row.file);
    const result = await openEditor(row, bitmap);
    if (!result.applied) return;
    const mode = currentMode();
    const target = computeTarget(bitmap.width, bitmap.height, mode);
    const limits = checkLimits(target.width, target.height);
    if (!limits.ok) {
      notify(limitMessage(mode, limits));
      return;
    }
    rebuilding = true;
    row.status = 'working';
    refresh();
    row.mask = result.mask;
    await buildPng(row, bitmap, target, Number($('sharpen').value) / 100, true);
    row.review = false;
    row.edited = true; // Converti dovrà chiedere prima di rifare tutto e perdere questo ritocco
  } catch (err) {
    notify(err.message);
  } finally {
    if (rebuilding && row.status === 'working') row.status = 'done';
    bitmap?.close();
    editing = false;
    refresh();
  }
}

function confirmRedo(count) {
  return new Promise((resolve) => {
    const dialog = $('confirm-redo');
    $('redo-count').textContent = count === 1 ? 'Hai ritoccato 1 immagine' : `Hai ritoccato ${count} immagini`;
    const answer = (ok) => { dialog.onclose = null; if (dialog.open) dialog.close(); resolve(ok); };
    $('redo-no').onclick = () => answer(false);
    $('redo-yes').onclick = () => answer(true);
    dialog.onclose = () => resolve(false); // Esc
    dialog.showModal();
  });
}

async function convertAll() {
  if (running || editing) return;
  const edited = rows.filter((r) => r.edited && r.status === 'done');
  if (edited.length && !(await confirmRedo(edited.length))) return;
  rows.forEach((r) => { r.edited = false; });
  running = true;
  const mode = currentMode();
  const sharpen = Number($('sharpen').value) / 100;
  const used = new Set();
  notify();
  let segmenter = null;
  if ($('cutout').checked) {
    refresh();
    try {
      segmenter = await prepareSegmenter();
    } catch (err) {
      notify(err.message);
      running = false;
      refresh();
      return;
    }
  }
  rows.forEach((r) => { r.status = 'pending'; });
  refresh();
  for (const row of rows) {
    row.status = 'working';
    refresh();
    await convertOne(row, mode, sharpen, used, segmenter);
    refresh();
  }
  running = false;
  refresh();
}

async function downloadAll() {
  notify();
  const files = rows.filter((r) => r.status === 'done').map((r) => ({ name: r.outName, blob: r.blob }));
  if (zipTooBig(files)) {
    notify('Sono troppi dati per un solo ZIP: scarica le immagini una per una con il pulsante Scarica, oppure convertile e scaricale a gruppi più piccoli.');
    return;
  }
  try {
    downloadBlob(await zipFiles(files), 'minimoe-png-hd.zip');
  } catch {
    notify('Non è stato possibile creare lo ZIP (probabilmente è troppo grande per la memoria). Scarica le immagini una per una o a gruppi più piccoli.');
  }
}

function init() {
  const dropzone = $('dropzone');
  $('file-input').addEventListener('change', (e) => {
    addFiles(e.target.files);
    e.target.value = '';
  });
  // Un file lasciato cadere fuori dall'area non deve far aprire l'immagine nella scheda (si perderebbe il lavoro).
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dropzone--over');
    if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
  });
  ['dragenter', 'dragover'].forEach((t) => dropzone.addEventListener(t, () => dropzone.classList.add('dropzone--over')));
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dropzone--over'));
  $('mode').addEventListener('change', refresh);
  $('width').addEventListener('input', refresh);
  $('sharpen').addEventListener('input', refresh);
  $('convert').addEventListener('click', convertAll);
  $('download-all').addEventListener('click', downloadAll);
  $('clear').addEventListener('click', () => $('confirm-clear').showModal());
  $('confirm-clear-no').addEventListener('click', () => $('confirm-clear').close());
  $('confirm-clear-yes').addEventListener('click', () => {
    rows.length = 0;
    $('confirm-clear').close();
    refresh();
  });
  if (globalThis.__MINIMOE_SEGMENTER__) globalThis.__minimoeRows = rows; // solo per i test
  refresh();
}

document.addEventListener('DOMContentLoaded', init);
