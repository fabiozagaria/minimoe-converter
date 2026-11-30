export const MAX_SIDE = 16000;
export const MAX_PIXELS = 200_000_000;

export function computeTarget(w, h, mode) {
  if (mode.type === 'width') {
    return { width: Math.max(1, Math.round(mode.value)), height: Math.max(1, Math.round((h * mode.value) / w)) };
  }
  return { width: Math.max(1, Math.round(w * mode.value)), height: Math.max(1, Math.round(h * mode.value)) };
}

// maxFactor è relativo alle dimensioni richieste: moltiplicale per stare nei limiti.
// maxWidth è la larghezza massima ammessa, mantenendo le proporzioni.
export function checkLimits(width, height) {
  const sideOk = Math.max(width, height) <= MAX_SIDE;
  const areaOk = width * height <= MAX_PIXELS;
  if (sideOk && areaOk) return { ok: true };
  const factor = Math.min(MAX_SIDE / Math.max(width, height), Math.sqrt(MAX_PIXELS / (width * height)));
  const maxFactor = Math.floor(factor * 100) / 100;
  const maxWidth = Math.max(1, Math.floor(width * factor));
  const reason = sideOk
    ? 'L’immagine supererebbe i 200 megapixel'
    : `Un lato supererebbe i ${MAX_SIDE} px`;
  return { ok: false, reason, maxFactor, maxWidth };
}

export function uniqueOutputName(name, used) {
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  let candidate = `${base}-hd.png`;
  for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${base}-hd-${n}.png`;
  used.add(candidate.toLowerCase());
  return candidate;
}
