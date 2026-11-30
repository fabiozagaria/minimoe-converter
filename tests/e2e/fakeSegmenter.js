// Segmentatore finto per i test: nessun modello, maschera deterministica.
// kind: 'center' (rettangolo centrale, dal 25% al 75%), 'empty' (tutto sfondo), 'full' (tutto soggetto).
export function fakeSegmenterScript(kind = 'center') {
  return `
    window.__segCalls = [];
    window.__MINIMOE_SEGMENTER__ = {
      id: 'fake', backend: 'fake',
      ready: async () => {},
      onProgress: () => {},
      segment: async (bitmap) => {
        const w = bitmap.width, h = bitmap.height;
        window.__segCalls.push({ w, h });
        const data = new Uint8ClampedArray(w * h);
        if (${JSON.stringify(kind)} === 'full') data.fill(255);
        if (${JSON.stringify(kind)} === 'center') {
          for (let y = Math.floor(h * 0.25); y < Math.floor(h * 0.75); y++)
            for (let x = Math.floor(w * 0.25); x < Math.floor(w * 0.75); x++) data[y * w + x] = 255;
        }
        return { width: w, height: h, data };
      },
    };
  `;
}
