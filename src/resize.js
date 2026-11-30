import pica from 'pica';

// Senza 'cib': con quella funzione attiva il filtro lanczos3 verrebbe delegato
// al ridimensionamento di createImageBitmap del browser, che non è Lanczos vero.
const resizer = pica({ features: ['js', 'wasm', 'ww'] });

export async function resizeBitmap(bitmap, target, sharpen) {
  const canvas = document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;
  await resizer.resize(bitmap, canvas, {
    filter: 'lanczos3',
    unsharpAmount: Math.round(sharpen * 100),
    unsharpRadius: 0.6,
    unsharpThreshold: 0,
  });
  return canvas;
}
