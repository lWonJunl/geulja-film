// GIF 인코더. 장면마다 최대 COLORS개의 색을 쓰고 LZW로 압축한다.
import { extractPalette, createIndexer } from './palette.js';

const COLORS = 64;
const PALETTE_EVERY = 6; // 몇 장면마다 색을 다시 고를지

export function createGif(width, height, delayMs) {
  const parts = [];
  let centers = [], indexer = null, count = 0;

  const u16 = v => [v & 255, v >> 8];
  parts.push(new Uint8Array([
    ...[...'GIF89a'].map(c => c.charCodeAt(0)), ...u16(width), ...u16(height), 0, 0, 0,
    // 무한 반복
    0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map(c => c.charCodeAt(0)), 3, 1, 0, 0, 0,
  ]));

  return {
    addFrame({ data }) {
      if (count++ % PALETTE_EVERY === 0) {
        centers = extractPalette(data, COLORS, centers);
        indexer = createIndexer(centers);
      }
      const table = new Uint8Array(COLORS * 3);
      indexer.colors.forEach((rgb, i) => table.set(rgb, i * 3));
      const pixels = new Uint8Array(width * height);
      for (let i = 0, p = 0; p < pixels.length; i += 4, p++) pixels[p] = indexer.index(data[i], data[i + 1], data[i + 2]);

      const bits = Math.log2(COLORS);
      parts.push(
        new Uint8Array([0x21, 0xf9, 4, 4, ...u16(Math.round(delayMs / 10)), 0, 0]),
        new Uint8Array([0x2c, 0, 0, 0, 0, ...u16(width), ...u16(height), 0x80 | (bits - 1)]),
        table, new Uint8Array([bits]), lzw(pixels, bits), new Uint8Array([0]),
      );
    },
    finish: () => new Blob([...parts, new Uint8Array([0x3b])], { type: 'image/gif' }),
  };
}

const children = new Int16Array(4096 * COLORS); // (앞 코드, 다음 색) -> 새 코드

/** 압축 결과를 GIF 규격대로 255바이트 이하 블록으로 나눠 돌려준다. */
function lzw(pixels, minBits) {
  const clear = 1 << minBits, end = clear + 1;
  let out = new Uint8Array(pixels.length + 1024), length = 1, blockStart = 0;
  let buffer = 0, filled = 0, bits = minBits + 1, next = end + 1;

  const byte = v => {
    if (length + 2 > out.length) { const bigger = new Uint8Array(out.length * 2); bigger.set(out); out = bigger; }
    out[length++] = v;
    if (length - blockStart === 256) { out[blockStart] = 255; blockStart = length++; }
  };
  const emit = code => {
    buffer |= code << filled;
    filled += bits;
    while (filled >= 8) { byte(buffer & 255); buffer >>>= 8; filled -= 8; }
  };

  children.fill(0);
  emit(clear);
  let prefix = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const key = prefix * COLORS + pixels[i];
    if (children[key]) { prefix = children[key]; continue; }
    emit(prefix);
    if (next < 4096) {
      if (next === 1 << bits) bits++;
      children[key] = next++;
    } else {
      emit(clear);
      children.fill(0);
      bits = minBits + 1;
      next = end + 1;
    }
    prefix = pixels[i];
  }
  emit(prefix);
  if (next === 1 << bits && bits < 12) bits++;
  emit(end);
  if (filled) byte(buffer & 255);
  out[blockStart] = length - blockStart - 1;
  // 마지막 블록이 비었으면 그 길이 바이트가 곧 끝 표시라서 뺀다.
  return out.slice(0, out[blockStart] ? length : blockStart);
}
