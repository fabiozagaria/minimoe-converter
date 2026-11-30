import { zipSync } from 'fflate';

// Oltre ~1,5 GB lo ZIP in memoria non è affidabile (verificato: 2,5 GB falliscono, e fflate non scrive ZIP64).
export const ZIP_LIMIT_BYTES = 1.5e9;

export function zipTooBig(files) {
  return files.reduce((n, f) => n + f.blob.size, 0) > ZIP_LIMIT_BYTES;
}

// I PNG sono già compressi: li archivio senza ricompressione (level 0).
export async function zipFiles(files) {
  const entries = {};
  for (const { name, blob } of files) {
    entries[name] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
  }
  return new Blob([zipSync(entries)], { type: 'application/zip' });
}
