import { createMask } from './mask.js';

// Media su finestra quadrata (2r+1), tagliata ai bordi; tempo lineare con somme prefisse.
function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const prefix = new Float64Array(Math.max(w, h) + 1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) prefix[x + 1] = prefix[x] + src[y * w + x];
    for (let x = 0; x < w; x++) {
      const a = Math.max(x - r, 0);
      const b = Math.min(x + r, w - 1);
      tmp[y * w + x] = (prefix[b + 1] - prefix[a]) / (b - a + 1);
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) prefix[y + 1] = prefix[y] + tmp[y * w + x];
    for (let y = 0; y < h; y++) {
      const a = Math.max(y - r, 0);
      const b = Math.min(y + r, h - 1);
      out[y * w + x] = (prefix[b + 1] - prefix[a]) / (b - a + 1);
    }
  }
  return out;
}

// Filtro guidato (He et al.): riallinea la maschera ai contorni veri dell'immagine.
export function guidedFilter(guide, mask, radius, eps) {
  const { width: w, height: h } = mask;
  const n = w * h;
  const I = new Float32Array(n);
  const p = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    I[i] = (0.299 * guide.data[i * 4] + 0.587 * guide.data[i * 4 + 1] + 0.114 * guide.data[i * 4 + 2]) / 255;
    p[i] = mask.data[i] / 255;
  }
  const II = I.map((v) => v * v);
  const Ip = I.map((v, i) => v * p[i]);
  const meanI = boxBlur(I, w, h, radius);
  const meanP = boxBlur(p, w, h, radius);
  const corrI = boxBlur(II, w, h, radius);
  const corrIp = boxBlur(Ip, w, h, radius);
  const a = new Float32Array(n);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const varI = corrI[i] - meanI[i] * meanI[i];
    const cov = corrIp[i] - meanI[i] * meanP[i];
    a[i] = cov / (varI + eps);
    b[i] = meanP[i] - a[i] * meanI[i];
  }
  const meanA = boxBlur(a, w, h, radius);
  const meanB = boxBlur(b, w, h, radius);
  const out = createMask(w, h);
  for (let i = 0; i < n; i++) {
    out.data[i] = Math.min(Math.max(meanA[i] * I[i] + meanB[i], 0), 1) * 255;
  }
  return out;
}

// Curva smoothstep: sotto `low` diventa 0, sopra `high` diventa 255, in mezzo passa morbida.
export function sharpenMask(mask, low = 0.25, high = 0.75) {
  const out = createMask(mask.width, mask.height);
  for (let i = 0; i < mask.data.length; i++) {
    const t = Math.min(Math.max((mask.data[i] / 255 - low) / (high - low), 0), 1);
    out.data[i] = t * t * (3 - 2 * t) * 255;
  }
  return out;
}

// Sostituisce il colore dei pixel di bordo con la media del soggetto vicino (pixel quasi opachi),
// così sul bordo non resta traccia del vecchio sfondo. Se si passa `base` (l'alpha che l'immagine aveva già),
// i pixel già semitrasparenti nell'originale (ombre, vetri) restano com'erano e non fanno da sorgente di
// colore; l'alpha in uscita è il minimo tra maschera e `base`. Senza `base` l'alpha è la maschera.
export function decontaminate(image, mask, radius = 8, base = null) {
  const { width: w, height: h } = mask;
  const n = w * h;
  const weight = new Float32Array(n);
  const wr = new Float32Array(n);
  const wg = new Float32Array(n);
  const wb = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (mask.data[i] >= 250 && (!base || base[i] >= 250)) {
      weight[i] = 1;
      wr[i] = image.data[i * 4];
      wg[i] = image.data[i * 4 + 1];
      wb[i] = image.data[i * 4 + 2];
    }
  }
  const bw = boxBlur(weight, w, h, radius);
  const br = boxBlur(wr, w, h, radius);
  const bg = boxBlur(wg, w, h, radius);
  const bb = boxBlur(wb, w, h, radius);
  const data = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const keep = mask.data[i] >= 250 || bw[i] < 1e-3 || (base !== null && base[i] < 255);
    data[i * 4] = keep ? image.data[i * 4] : br[i] / bw[i];
    data[i * 4 + 1] = keep ? image.data[i * 4 + 1] : bg[i] / bw[i];
    data[i * 4 + 2] = keep ? image.data[i * 4 + 2] : bb[i] / bw[i];
    data[i * 4 + 3] = base ? Math.min(mask.data[i], base[i]) : mask.data[i];
  }
  return { width: w, height: h, data };
}
