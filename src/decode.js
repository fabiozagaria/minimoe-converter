const HEIC_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'];

async function isHeic(file) {
  if (/\.(heic|heif)$/i.test(file.name) || /^image\/hei[cf]/i.test(file.type)) return true;
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (head.length < 12) return false;
  const text = (from, to) => String.fromCharCode(...head.subarray(from, to));
  return text(4, 8) === 'ftyp' && HEIC_BRANDS.includes(text(8, 12));
}

function unreadable(file, cause) {
  const err = new Error(`Impossibile leggere "${file.name}": il file è danneggiato o in un formato non supportato.`);
  err.cause = cause;
  return err;
}

let decoder;

// Una sola istanza: libheif-js libera il contesto precedente solo quando lo stesso decoder decodifica di nuovo.
export async function heifDecoder() {
  if (!decoder) {
    const mod = await import('libheif-js/wasm-bundle');
    decoder = new (mod.default ?? mod).HeifDecoder();
  }
  return decoder;
}

async function decodeHeic(file) {
  const images = (await heifDecoder()).decode(new Uint8Array(await file.arrayBuffer()));
  if (!images.length) throw new Error('HEIC non decodificabile');
  const image = images[0];
  try {
    const imageData = new ImageData(image.get_width(), image.get_height());
    const filled = await new Promise((resolve) => image.display(imageData, resolve));
    if (!filled) throw new Error('Decodifica HEIC fallita');
    return await createImageBitmap(imageData);
  } finally {
    images.forEach((i) => i.free?.());
  }
}

export async function decodeToBitmap(file) {
  try {
    if (await isHeic(file)) return await decodeHeic(file);
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (cause) {
    throw unreadable(file, cause);
  }
}
