import { resizeMask } from './mask.js';
import { guidedFilter, sharpenMask, decontaminate } from './refine.js';

// Il filtro guidato alloca molti array grandi quanto l'immagine: sopra questo lato lavora a risoluzione ridotta.
const WORK_MAX = 3072;

function canvasOf(width, height) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function readPixels(source, width, height) {
  const ctx = canvasOf(width, height).getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
}

function canvasFrom(image) {
  const c = canvasOf(image.width, image.height);
  c.getContext('2d').putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
  return c;
}

// Ritaglio alla risoluzione della sorgente: maschera agganciata ai contorni veri, bordi nitidi,
// colori del bordo ripuliti. L'alpha finale è il minimo tra quella già presente e la maschera.
export async function composeCutout(source, mask) {
  const W = source.width;
  const H = source.height;
  const full = readPixels(source, W, H);
  const scale = Math.min(1, WORK_MAX / Math.max(W, H));
  const w = Math.max(1, Math.round(W * scale));
  const h = Math.max(1, Math.round(H * scale));
  const small = scale < 1 ? readPixels(source, w, h) : full;

  // `refined` è solo la maschera del modello; l'alpha che l'immagine aveva già entra in `decontaminate` come `base`.
  const refined = sharpenMask(
    guidedFilter(small, resizeMask(mask, w, h), Math.max(2, Math.round(Math.max(w, h) / 300)), 1e-3),
  );
  const baseSmall = new Uint8ClampedArray(w * h);
  for (let i = 0; i < baseSmall.length; i++) baseSmall[i] = small.data[i * 4 + 3];
  const cleaned = decontaminate(small, refined, Math.max(4, Math.round(Math.max(w, h) / 250)), baseSmall);

  // Ombre e vetri: alpha già intermedia nell'originale. Chi chiama non deve riaffilarla con sharpenAlpha.
  let softAlpha = false;
  for (let i = 3; i < full.data.length; i += 4) {
    if (full.data[i] > 0 && full.data[i] < 255) { softAlpha = true; break; }
  }
  const finish = (canvas) => Object.assign(canvas, { softAlpha });
  if (scale === 1) return finish(canvasFrom(cleaned));

  // Sorgente più grande della risoluzione di lavoro: maschera e colori del bordo tornano a piena risoluzione.
  const maskFull = sharpenMask(resizeMask(refined, W, H));
  const opaque = new Uint8ClampedArray(cleaned.data);
  for (let i = 3; i < opaque.length; i += 4) opaque[i] = 255;
  const colours = readPixels(canvasFrom({ width: w, height: h, data: opaque }), W, H);
  const out = full.data;
  for (let i = 0; i < W * H; i++) {
    if (maskFull.data[i] < 250) {
      out[i * 4] = colours.data[i * 4];
      out[i * 4 + 1] = colours.data[i * 4 + 1];
      out[i * 4 + 2] = colours.data[i * 4 + 2];
    }
    out[i * 4 + 3] = Math.min(out[i * 4 + 3], maskFull.data[i]);
  }
  return finish(canvasFrom(full));
}

// Dopo l'ingrandimento l'alpha torna morbida: la stessa curva dei mezzi toni la rende di nuovo netta.
export function sharpenAlpha(canvas, low = 0.25, high = 0.75) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 3; i < img.data.length; i += 4) {
    const t = Math.min(Math.max((img.data[i] / 255 - low) / (high - low), 0), 1);
    img.data[i] = t * t * (3 - 2 * t) * 255;
  }
  ctx.putImageData(img, 0, 0);
}

function drawChecker(ctx, width, height) {
  const size = 16;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#ebe2f0';
  for (let y = 0; y < height; y += size) {
    for (let x = ((y / size) % 2) * size; x < width; x += size * 2) ctx.fillRect(x, y, size, size);
  }
}

// Anteprima del ritaglio su uno sfondo scelto: serve solo a controllare, non cambia il file.
export function drawPreview(ctx, cutout, bg) {
  const { width, height } = ctx.canvas;
  ctx.clearRect(0, 0, width, height);
  if (bg.type === 'checker') drawChecker(ctx, width, height);
  else if (bg.type === 'color') {
    ctx.fillStyle = bg.value;
    ctx.fillRect(0, 0, width, height);
  } else if (bg.type === 'gradient') {
    const g = ctx.createLinearGradient(0, 0, width, height);
    g.addColorStop(0, bg.from);
    g.addColorStop(1, bg.to);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  } else if (bg.type === 'image') {
    const k = Math.max(width / bg.bitmap.width, height / bg.bitmap.height);
    const dw = bg.bitmap.width * k;
    const dh = bg.bitmap.height * k;
    ctx.drawImage(bg.bitmap, (width - dw) / 2, (height - dh) / 2, dw, dh);
  }
  ctx.drawImage(cutout, 0, 0, width, height);
}
