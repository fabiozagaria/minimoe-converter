import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { setPngDpi } from '../src/png.js';

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}

function minimalPng(extra = []) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(Buffer.from([0, 255, 0, 0, 255]));
  return new Uint8Array(
    Buffer.concat([SIG, chunk('IHDR', ihdr), ...extra, chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]),
  );
}

function parseChunks(bytes) {
  const buf = Buffer.from(bytes);
  const out = [];
  let off = 8;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    const crc = buf.readUInt32BE(off + 8 + len);
    out.push({ type, data, crc, crcOk: (zlib.crc32(buf.subarray(off + 4, off + 8 + len)) >>> 0) === crc });
    off += 12 + len;
  }
  return out;
}

test('setPngDpi inserts pHYs right after IHDR with 300 DPI and a valid CRC', () => {
  const result = parseChunks(setPngDpi(minimalPng(), 300));
  assert.deepEqual(result.map((c) => c.type), ['IHDR', 'pHYs', 'IDAT', 'IEND']);
  const phys = result[1];
  assert.equal(phys.data.readUInt32BE(0), 11811);
  assert.equal(phys.data.readUInt32BE(4), 11811);
  assert.equal(phys.data[8], 1);
  assert.ok(phys.crcOk);
  assert.ok(result.every((c) => c.crcOk));
});

test('setPngDpi replaces an existing pHYs chunk instead of duplicating it', () => {
  const old = Buffer.alloc(9);
  old.writeUInt32BE(2835, 0);
  old.writeUInt32BE(2835, 4);
  old[8] = 1;
  const result = parseChunks(setPngDpi(minimalPng([chunk('pHYs', old)]), 300));
  const phys = result.filter((c) => c.type === 'pHYs');
  assert.equal(phys.length, 1);
  assert.equal(phys[0].data.readUInt32BE(0), 11811);
});

test('setPngDpi throws on input that is not a PNG', () => {
  assert.throws(() => setPngDpi(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]), 300), /PNG/);
});
