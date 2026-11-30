import './calm-theme.css';
import './app.css';
import { decodeToBitmap } from './decode.js';
import { resizeBitmap } from './resize.js';
import { canvasToPng } from './png.js';
import { computeTarget, checkLimits, uniqueOutputName } from './plan.js';
import { zipFiles, zipTooBig } from './zip.js';
import { renderList, downloadBlob } from './ui.js';

const $ = (id) => document.getElementById(id);
const rows = [];
let running = false;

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

function refresh() {
  const mode = currentMode();
  const modeOk = mode.type === 'factor' || (Number.isFinite(mode.value) && mode.value >= 1);
  $('width-field').hidden = $('mode').value !== 'width';
  $('sharpen-value').textContent = $('sharpen').value;
  $('convert').disabled = running || rows.length === 0 || !modeOk;
  $('clear').disabled = running || rows.length === 0;
  $('download-all').disabled = running || !rows.some((r) => r.status === 'done');
  renderList($('list'), rows, (row) => downloadBlob(row.blob, row.outName));
}

function addFiles(files) {
  notify();
  for (const file of files) rows.push({ file, status: 'pending' });
  refresh();
}

async function convertOne(row, mode, sharpen, used) {
  let bitmap;
  try {
    bitmap = await decodeToBitmap(row.file);
    const target = computeTarget(bitmap.width, bitmap.height, mode);
    const limits = checkLimits(target.width, target.height);
    if (!limits.ok) throw new Error(limitMessage(mode, limits));
    const canvas = await resizeBitmap(bitmap, target, sharpen);
    row.blob = await canvasToPng(canvas, 300);
    canvas.width = canvas.height = 0;
    row.width = target.width;
    row.height = target.height;
    row.outName = uniqueOutputName(row.file.name, used);
    row.status = 'done';
  } catch (err) {
    row.status = 'error';
    row.message = err.message;
    row.blob = row.outName = undefined;
  } finally {
    bitmap?.close();
  }
}

async function convertAll() {
  running = true;
  const mode = currentMode();
  const sharpen = Number($('sharpen').value) / 100;
  const used = new Set();
  notify();
  rows.forEach((r) => { r.status = 'pending'; });
  refresh();
  for (const row of rows) {
    row.status = 'working';
    refresh();
    await convertOne(row, mode, sharpen, used);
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
  refresh();
}

document.addEventListener('DOMContentLoaded', init);
