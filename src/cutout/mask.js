// Maschera del soggetto: 255 = soggetto, 0 = sfondo. Nessun DOM, testabile in Node.

export function createMask(width, height, fill = 0) {
  return { width, height, data: new Uint8ClampedArray(width * height).fill(fill) };
}

export function resizeMask(mask, width, height) {
  const out = createMask(width, height);
  const { width: sw, height: sh, data: src } = mask;
  for (let y = 0; y < height; y++) {
    const fy = Math.min(Math.max((y + 0.5) * (sh / height) - 0.5, 0), sh - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(y0 + 1, sh - 1);
    const wy = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(Math.max((x + 0.5) * (sw / width) - 0.5, 0), sw - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(x0 + 1, sw - 1);
      const wx = fx - x0;
      const top = src[y0 * sw + x0] * (1 - wx) + src[y0 * sw + x1] * wx;
      const bottom = src[y1 * sw + x0] * (1 - wx) + src[y1 * sw + x1] * wx;
      out.data[y * width + x] = top * (1 - wy) + bottom * wy;
    }
  }
  return out;
}

export function coverage(mask) {
  let on = 0;
  for (const v of mask.data) if (v >= 128) on++;
  return on / mask.data.length;
}

// Tratto circolare con bordo morbido; modifica la maschera sul posto.
export function paintStroke(mask, { x, y, radius, softness, mode }) {
  const inner = radius * (1 - softness);
  const x0 = Math.max(0, Math.floor(x - radius));
  const x1 = Math.min(mask.width - 1, Math.ceil(x + radius));
  const y0 = Math.max(0, Math.floor(y - radius));
  const y1 = Math.min(mask.height - 1, Math.ceil(y + radius));
  for (let py = y0; py <= y1; py++) {
    for (let px = x0; px <= x1; px++) {
      const d = Math.hypot(px - x, py - y);
      if (d > radius) continue;
      const w = d <= inner ? 1 : 1 - (d - inner) / (radius - inner);
      const i = py * mask.width + px;
      const v = mask.data[i];
      mask.data[i] = mode === 'erase' ? v * (1 - w) : v + (255 - v) * w;
    }
  }
}

const copy = (m) => ({ width: m.width, height: m.height, data: new Uint8ClampedArray(m.data) });

// Cronologia di copie: `limit` passaggi di annulla al massimo.
export function createHistory(initial, limit = 20) {
  let states = [copy(initial)];
  let index = 0;
  return {
    push(m) {
      states = states.slice(0, index + 1);
      states.push(copy(m));
      if (states.length > limit + 1) states.shift();
      index = states.length - 1;
    },
    undo() {
      if (index === 0) return null;
      index--;
      return copy(states[index]);
    },
    redo() {
      if (index >= states.length - 1) return null;
      index++;
      return copy(states[index]);
    },
    canUndo: () => index > 0,
    canRedo: () => index < states.length - 1,
    current: () => copy(states[index]),
  };
}
