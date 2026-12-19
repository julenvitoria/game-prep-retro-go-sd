/* A CD as a .chd (MAME's format, version 5) with blocks of two sectors: what
 * `chdman createcd -hs 4896 -c cdzl,cdfl` is for, and for the same reason, the Mega-CD core, which
 * has no memory for chdman's usual blocks of eight.
 *
 *   encodeJob(files, job)          some hunks (blocks) of a disc, compressed; in any order
 *   new ChdFile(disc, store)       .add(result), in the disc's order; .finish() -> Blob
 *
 * A disc is {tracks: [{number, type, frames, pregap, pregapInFile, postgap}], runs: [...]}, from
 * js/disc.js. A run is a track's sectors in a file: {file, offset, frames, size, audio, big}
 * (size: 2352 bytes a sector, or 2048; big: samples in big endian). `files` are Blobs, or what
 * reads as one (js/mp3.js): they are read by pieces, a disc does not fit in memory everywhere.
 *
 * Nothing of the page in here: tools/make_chd.mjs runs it in Node. The
 * compressors are plain JavaScript, so the file is the same in every browser, and written for
 * blocks this small: the browser's own CompressionStream is no faster with them. After MAME's
 * chd.cpp, chdcodec.cpp and cdrom.cpp (BSD-3-Clause, Aaron Giles) and libFLAC's way of choosing
 * (BSD-3-Clause, Josh Coalson, Xiph.Org); no code of theirs.
 */

import { Store } from "./scratch.js";

export const SECTOR = 2352;
const SUBCODE = 96, FRAME = SECTOR + SUBCODE;
export const HUNK_SECTORS = 2;                      // (the core takes no more)
const HUNK = HUNK_SECTORS * SECTOR, HUNK_BYTES = HUNK_SECTORS * FRAME;
const ZLIB = 0, FLAC = 1, RAW = 4, SAME = 5;        // how a hunk is kept: a codec's number, as it is, or as another one

// ---------------------------------------------------------------------------- checksums

// CRC-16, four bytes at a time: t[k] is what a byte does when k more come after it.
function crc16Tables(poly) {
  const t = Array.from({ length: 4 }, () => new Uint16Array(256));
  for (let i = 0; i < 256; i++) {
    let c = i << 8;
    for (let k = 0; k < 8; k++) c = c & 0x8000 ? (c << 1) ^ poly : c << 1;
    t[0][i] = c;
  }
  for (let k = 1; k < 4; k++) for (let i = 0; i < 256; i++) { const c = t[k - 1][i]; t[k][i] = (c << 8) ^ t[0][c >>> 8]; }
  return t;
}
const CCITT = crc16Tables(0x1021), CRC_FLAC = crc16Tables(0x8005);
const CRC8 = new Uint8Array(256).map((_, i) => {
  for (let k = 0; k < 8; k++) i = i & 0x80 ? (i << 1) ^ 7 : i << 1;
  return i;
});

function crc16(tables, b, i, to, c) {
  const t0 = tables[0], t1 = tables[1], t2 = tables[2], t3 = tables[3];
  for (; i + 4 <= to; i += 4) c = t3[c >>> 8 ^ b[i]] ^ t2[c & 0xff ^ b[i + 1]] ^ t1[b[i + 2]] ^ t0[b[i + 3]];
  for (; i < to; i++) c = (c << 8) & 0xffff ^ t0[c >>> 8 ^ b[i]];
  return c;
}

// CRC-16 as a .chd's map has it, of b[from, to) after the bytes that gave c
export const crcCcitt = (b, from = 0, to = b.length, c = 0xffff) => crc16(CCITT, b, from, to, c);

// The CRC of a hunk with its subcode (zeros: a .cue has none)
const NOTHING = new Uint8Array(SUBCODE);
function hunkCrc(b) {
  let c = 0xffff;
  for (let s = 0; s < HUNK; s += SECTOR) c = crc16(CCITT, NOTHING, 0, SUBCODE, crc16(CCITT, b, s, s + SECTOR, c));
  return c;
}

// What a hunk was made into, in 128 bits (MurmurHash3, Austin Appleby, public domain), written
// to m at p: two hunks with the same mark are the same. (It clears some bytes after the end.)
function mark(b, o, end, m, p) {
  const v = new DataView(b.buffer, b.byteOffset);
  let h1 = end - o, h2 = h1, h3 = h1, h4 = h1;
  b.fill(0, end, end + 16);
  for (; o < end; o += 16) {
    let k1 = Math.imul(v.getInt32(o, true), 0x239b961b), k2 = Math.imul(v.getInt32(o + 4, true), 0xab0e9789);
    let k3 = Math.imul(v.getInt32(o + 8, true), 0x38b34ae5), k4 = Math.imul(v.getInt32(o + 12, true), 0xa1e38b93);
    h1 ^= Math.imul(k1 << 15 | k1 >>> 17, 0xab0e9789); h1 = h1 << 19 | h1 >>> 13; h1 = Math.imul(h1 + h2, 5) + 0x561ccd1b | 0;
    h2 ^= Math.imul(k2 << 16 | k2 >>> 16, 0x38b34ae5); h2 = h2 << 17 | h2 >>> 15; h2 = Math.imul(h2 + h3, 5) + 0x0bcaa747 | 0;
    h3 ^= Math.imul(k3 << 17 | k3 >>> 15, 0xa1e38b93); h3 = h3 << 15 | h3 >>> 17; h3 = Math.imul(h3 + h4, 5) + 0x96cd1c35 | 0;
    h4 ^= Math.imul(k4 << 18 | k4 >>> 14, 0x239b961b); h4 = h4 << 13 | h4 >>> 19; h4 = Math.imul(h4 + h1, 5) + 0x32ac3b17 | 0;
  }
  const mix = (h) => { h = Math.imul(h ^ h >>> 16, 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return h ^ h >>> 16; };
  h1 = h1 + h2 + h3 + h4 | 0; h2 = h2 + h1 | 0; h3 = h3 + h1 | 0; h4 = h4 + h1 | 0;
  h1 = mix(h1); h2 = mix(h2); h3 = mix(h3); h4 = mix(h4);
  h1 = h1 + h2 + h3 + h4 | 0;
  m[p] = h1; m[p + 1] = h2 + h1; m[p + 2] = h3 + h1; m[p + 3] = h4 + h1;
}

export class Sha1 {
  constructor() {
    this.h = new Int32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0]);
    this.w = new Int32Array(80);
    this.part = new Uint8Array(64);
    this.n = 0;                                     // (bytes so far: a disc is under 2^53)
  }

  blocks(b, o, end) {
    const { h, w } = this;
    let a = h[0], b1 = h[1], c = h[2], d = h[3], e = h[4];
    for (; o + 64 <= end; o += 64) {
      for (let i = 0, p = o; i < 16; i++, p += 4) w[i] = b[p] << 24 | b[p + 1] << 16 | b[p + 2] << 8 | b[p + 3];
      for (let i = 16; i < 80; i++) { const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = x << 1 | x >>> 31; }
      const a0 = a, b0 = b1, c0 = c, d0 = d, e0 = e;
      let i = 0;
      for (; i < 20; i++) { const t = ((a << 5 | a >>> 27) + (b1 & c | ~b1 & d) + e + w[i] + 0x5a827999) | 0; e = d; d = c; c = b1 << 30 | b1 >>> 2; b1 = a; a = t; }
      for (; i < 40; i++) { const t = ((a << 5 | a >>> 27) + (b1 ^ c ^ d) + e + w[i] + 0x6ed9eba1) | 0; e = d; d = c; c = b1 << 30 | b1 >>> 2; b1 = a; a = t; }
      for (; i < 60; i++) { const t = ((a << 5 | a >>> 27) + (b1 & c | b1 & d | c & d) + e + w[i] - 0x70e44324) | 0; e = d; d = c; c = b1 << 30 | b1 >>> 2; b1 = a; a = t; }
      for (; i < 80; i++) { const t = ((a << 5 | a >>> 27) + (b1 ^ c ^ d) + e + w[i] - 0x359d3e2a) | 0; e = d; d = c; c = b1 << 30 | b1 >>> 2; b1 = a; a = t; }
      a = (a + a0) | 0; b1 = (b1 + b0) | 0; c = (c + c0) | 0; d = (d + d0) | 0; e = (e + e0) | 0;
    }
    h[0] = a; h[1] = b1; h[2] = c; h[3] = d; h[4] = e;
    return o;
  }

  add(b) {
    let o = 0, have = this.n % 64;
    this.n += b.length;
    if (have) {
      o = Math.min(64 - have, b.length);
      this.part.set(b.subarray(0, o), have);
      if (have + o < 64) return this;
      this.blocks(this.part, 0, 64);
    }
    o = this.blocks(b, o, b.length);
    this.part.set(b.subarray(o));
    return this;
  }

  done() {
    const end = new Uint8Array(((this.n % 64) < 56 ? 64 : 128) - (this.n % 64)), v = new DataView(end.buffer);
    end[0] = 0x80;
    v.setUint32(end.length - 8, Math.floor(this.n / 0x20000000));
    v.setUint32(end.length - 4, (this.n * 8) >>> 0);
    this.add(end);
    const r = new Uint8Array(20), o = new DataView(r.buffer);
    for (let i = 0; i < 5; i++) o.setInt32(4 * i, this.h[i]);
    return r;
  }
}
const sha1 = (b) => new Sha1().add(b).done();

// ---------------------------------------------------------------------------- a data sector

// The error correction of a data sector (P and Q, 276 bytes) and its sync can be made again
// from the rest: the codec leaves them out when they are right, and says so in a bit.
const ECC_LO = new Uint8Array(256), ECC_HI = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const j = (i << 1) ^ (i & 0x80 ? 0x11d : 0);
  ECC_LO[i] = j;
  ECC_HI[i ^ (j & 0xff)] = i;
}
function parityRight(b, s, columns, rows, step, down, at) {
  const size = columns * rows, skip = b[s + 15] === 2 ? 4 : 0;    // (mode 2: its address counts as 0)
  for (let c = 0; c < columns; c++) {
    let i = (c >> 1) * step + (c & 1), x = 0, y = 0;
    for (let r = 0; r < rows; r++) {
      const v = i < skip ? 0 : b[s + 12 + i];
      i += down;
      if (i >= size) i -= size;
      y ^= v;
      x = ECC_LO[x ^ v];
    }
    x = ECC_HI[ECC_LO[x] ^ y];
    if (b[at + c] !== x || b[at + columns + c] !== (x ^ y)) return false;
  }
  return true;
}
// The same, made: a data sector's sync, P and Q from the rest (what a .chd leaves out, js/chdread.js)
function parityMake(b, s, columns, rows, step, down, at) {
  const size = columns * rows, skip = b[s + 15] === 2 ? 4 : 0;
  for (let c = 0; c < columns; c++) {
    let i = (c >> 1) * step + (c & 1), x = 0, y = 0;
    for (let r = 0; r < rows; r++) {
      const v = i < skip ? 0 : b[s + 12 + i];
      i += down;
      if (i >= size) i -= size;
      y ^= v;
      x = ECC_LO[x ^ v];
    }
    x = ECC_HI[ECC_LO[x] ^ y];
    b[at + c] = x;
    b[at + columns + c] = x ^ y;
  }
}
export function eccMake(b, s) {
  b[s] = b[s + 11] = 0;
  b.fill(0xff, s + 1, s + 11);
  parityMake(b, s, 86, 24, 2, 86, s + 2076);        // (Q is of P too: P first)
  parityMake(b, s, 52, 43, 86, 88, s + 2248);
}
function eccRight(b, s) {
  if (b[s] || b[s + 11]) return false;
  for (let i = 1; i < 11; i++) if (b[s + i] !== 0xff) return false;
  return parityRight(b, s, 86, 24, 2, 86, s + 2076) && parityRight(b, s, 52, 43, 86, 88, s + 2248);
}

// ---------------------------------------------------------------------------- Huffman codes

// The lengths of a code for the symbols counted in freq, `limit` bits at most. A code of one
// symbol gets a second one (a decoder may want a complete code). -> how many symbols it has
const order = new Float64Array(600), weight = new Float64Array(600), parent = new Int32Array(600), ofLength = new Int32Array(33);
function codeLengths(freq, n, limit, len) {
  let m = 0;
  for (let s = 0; s < n; s++) { len[s] = 0; if (freq[s]) order[m++] = freq[s] * 1024 + s; }
  if (m < 2) {
    const s = m ? order[0] % 1024 : 0;
    len[s] = len[s ? 0 : 1] = 1;
    return 2;
  }
  order.subarray(0, m).sort();
  for (let i = 0; i < m; i++) weight[i] = Math.floor(order[i] / 1024);
  // the two lightest joined, again and again: leaves and knots are two queues, both in order
  for (let k = m, a = 0, b = m; k < 2 * m - 1; k++) {
    let w = 0;
    for (let j = 0; j < 2; j++) {
      const x = a < m && (b >= k || weight[a] <= weight[b]) ? a++ : b++;
      w += weight[x];
      parent[x] = k;
    }
    weight[k] = w;
  }
  const depth = weight;                             // (their weights are not needed any more)
  ofLength.fill(0);
  depth[2 * m - 2] = 0;
  for (let k = 2 * m - 3; k >= 0; k--) {
    depth[k] = depth[parent[k]] + 1;
    if (k < m) ofLength[Math.min(limit, depth[k])]++;
  }
  // too long ones were cut: room is made for them by lengthening others
  let room = 0;
  for (let l = 1; l <= limit; l++) room += ofLength[l] << (limit - l);
  for (; room > 1 << limit; room--) {
    ofLength[limit]--;
    let l = limit - 1;
    while (!ofLength[l]) l--;
    ofLength[l]--;
    ofLength[l + 1] += 2;
  }
  for (let l = limit, i = 0; l; l--) for (let k = ofLength[l]; k; k--) len[order[i++] % 1024] = l;
  return m;
}

// ---------------------------------------------------------------------------- deflate

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = new Int32Array(30), DIST_EXTRA = new Int32Array(30);
for (let i = 0, d = 1; i < 30; i++) { DIST_BASE[i] = d; DIST_EXTRA[i] = Math.max(0, (i >> 1) - 1); d += 1 << DIST_EXTRA[i]; }
const LEN_CODE = new Uint8Array(259), DIST_CODE = new Uint8Array(HUNK + 1);
for (let c = 0, l = 3; l < 259; l++) { while (c < 28 && LEN_BASE[c + 1] <= l) c++; LEN_CODE[l] = c; }
for (let c = 0, d = 1; d <= HUNK; d++) { while (c < 29 && DIST_BASE[c + 1] <= d) c++; DIST_CODE[d] = c; }
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

const REVERSED = new Uint8Array(256).map((_, i) => { let r = 0; for (let k = 0; k < 8; k++) r |= (i >> k & 1) << (7 - k); return r; });
function deflateCodes(len, n, code) {
  const next = new Int32Array(17), count = new Int32Array(17);
  for (let s = 0; s < n; s++) count[len[s]]++;
  count[0] = 0;
  for (let l = 1, c = 0; l < 16; l++) next[l + 1] = c = (c + count[l]) << 1;
  for (let s = 0; s < n; s++) {
    const l = len[s];
    if (!l) continue;
    const c = next[l]++;
    code[s] = (REVERSED[c & 0xff] << 8 | REVERSED[c >> 8]) >> (16 - l);
  }
}
const FIXED_LEN = new Uint8Array(288).map((_, s) => (s < 144 ? 8 : s < 256 ? 9 : s < 280 ? 7 : 8)), FIXED_DLEN = new Uint8Array(30).fill(5);
const FIXED_CODE = new Uint16Array(288), FIXED_DCODE = new Uint16Array(30);
deflateCodes(FIXED_LEN, 288, FIXED_CODE);
deflateCodes(FIXED_DLEN, 30, FIXED_DCODE);

const HASH_BITS = 13, CHAIN = 64, GOOD = 16;         // (zlib's 4096 places to look at win 0.1% and take three times as long)
const head = new Int32Array(1 << HASH_BITS).fill(-1), prev = new Int32Array(HUNK);
let base = 0;                                       // (positions are kept as base + i: lower ones are of blocks before)
const token = new Int32Array(HUNK + 1);             // a byte, or distance << 16 | length
const litFreq = new Int32Array(286), distFreq = new Int32Array(30), clFreq = new Int32Array(19);
const litLen = new Uint8Array(286), distLen = new Uint8Array(30), clLen = new Uint8Array(19);
const litCode = new Uint16Array(286), distCode = new Uint16Array(30), clCode = new Uint16Array(19);
const runs = new Int32Array(320);                   // the code lengths, by runs: symbol | extra << 5

// The block as literals and matches: the longest match at each place, put off by one byte if
// the next place has a longer one (zlib's level 9). -> number of tokens
function findMatches(b, n) {
  let nt = 0, length = 2, distance = 0, pending = false;
  litFreq.fill(0);
  distFreq.fill(0);
  if (base > 0x7f000000) { head.fill(-1); base = 0; }
  for (let i = 0; i < n; i++) {
    const before = length, beforeDistance = distance;
    length = 2;
    if (i + 3 <= n) {
      const h = Math.imul(b[i] | b[i + 1] << 8 | b[i + 2] << 16, 0x9e3779b1) >>> (32 - HASH_BITS);
      let at = head[h] - base;
      head[h] = base + i;
      prev[i] = at;
      if (at >= 0 && before < 258) {
        const most = Math.min(258, n - i);
        let best = Math.min(before, most);
        for (let end = b[i + best], left = before >= GOOD ? CHAIN >> 2 : CHAIN; at >= 0 && best < most && left--; at = prev[at]) {
          if (b[at + best] !== end || b[at] !== b[i] || b[at + 1] !== b[i + 1]) continue;
          let l = 2;
          while (l < most && b[at + l] === b[i + l]) l++;
          if (l > best) { length = best = l; distance = i - at; end = b[i + best]; }
        }
      }
    }
    if (before >= 3 && length <= before) {
      token[nt++] = beforeDistance << 16 | before;
      litFreq[257 + LEN_CODE[before]]++;
      distFreq[DIST_CODE[beforeDistance]]++;
      for (const end = i + before - 2; i < end;) {  // (the bytes it covers go in the table too)
        i++;
        if (i + 3 > n) continue;
        const h = Math.imul(b[i] | b[i + 1] << 8 | b[i + 2] << 16, 0x9e3779b1) >>> (32 - HASH_BITS);
        prev[i] = head[h] - base;
        head[h] = base + i;
      }
      pending = false;
      length = 2;
    } else {
      if (pending) { token[nt++] = b[i - 1]; litFreq[b[i - 1]]++; }
      pending = true;
    }
  }
  if (pending) { token[nt++] = b[n - 1]; litFreq[b[n - 1]]++; }
  litFreq[256] = 1;
  base += n;
  return nt;
}

const bitsOf = (freq, len, n) => { let t = 0; for (let s = 0; s < n; s++) t += freq[s] * len[s]; return t; };

// b[0..n) deflated into out at o: one block, the shortest of the three kinds. -> its end
function deflate(b, n, out, o) {
  const nt = findMatches(b, n);
  codeLengths(litFreq, 286, 15, litLen);
  codeLengths(distFreq, 30, 15, distLen);
  let nl = 286, nd = 30;
  while (nl > 257 && !litLen[nl - 1]) nl--;
  while (nd > 1 && !distLen[nd - 1]) nd--;
  // the two lists of lengths, with their runs shortened, in a code of their own
  let nr = 0, headBits = 14;
  clFreq.fill(0);
  const run = (symbol, extra, bits) => { runs[nr++] = symbol | extra << 5; clFreq[symbol]++; headBits += bits; };
  const lengthAt = (i) => (i < nl ? litLen[i] : distLen[i - nl]);
  for (let i = 0; i < nl + nd;) {
    const l = lengthAt(i);
    let k = 1;
    while (i + k < nl + nd && lengthAt(i + k) === l) k++;
    i += k;
    if (!l) {
      for (; k >= 11; k -= Math.min(138, k)) run(18, Math.min(138, k) - 11, 7);
      if (k >= 3) { run(17, k - 3, 3); k = 0; }
    } else {
      run(l, 0, 0);
      for (k--; k >= 3; k -= Math.min(6, k)) run(16, Math.min(6, k) - 3, 2);
    }
    while (k--) run(l, 0, 0);
  }
  codeLengths(clFreq, 19, 7, clLen);
  let nc = 19;
  while (nc > 4 && !clLen[CL_ORDER[nc - 1]]) nc--;
  headBits += 3 * nc + bitsOf(clFreq, clLen, 19);

  let extra = 3;
  for (let s = 8; s < 28; s++) extra += litFreq[257 + s] * LEN_EXTRA[s];
  for (let s = 4; s < 30; s++) extra += distFreq[s] * DIST_EXTRA[s];
  const own = headBits + bitsOf(litFreq, litLen, 286) + bitsOf(distFreq, distLen, 30) + extra;
  const fixed = bitsOf(litFreq, FIXED_LEN, 286) + bitsOf(distFreq, FIXED_DLEN, 30) + extra;
  if (Math.min(own, fixed) > 8 * n + 40) {          // stored, as it is
    out[o] = 1;
    out[o + 1] = n; out[o + 2] = n >> 8;
    out[o + 3] = ~n; out[o + 4] = ~n >> 8;
    out.set(b.subarray(0, n), o + 5);
    return o + 5 + n;
  }

  let acc = 0, have = 0;                            // (bits go in from the lowest up)
  const put = (v, bits) => {
    acc |= v << have;
    have += bits;
    while (have >= 8) { out[o++] = acc; acc >>>= 8; have -= 8; }
  };
  let ll = FIXED_LEN, lc = FIXED_CODE, dl = FIXED_DLEN, dc = FIXED_DCODE;
  if (fixed <= own) put(1 | 1 << 1, 3);
  else {
    deflateCodes(litLen, 286, litCode);
    deflateCodes(distLen, 30, distCode);
    deflateCodes(clLen, 19, clCode);
    ll = litLen; lc = litCode; dl = distLen; dc = distCode;
    put(1 | 2 << 1 | (nl - 257) << 3 | (nd - 1) << 8 | (nc - 4) << 13, 17);
    for (let i = 0; i < nc; i++) put(clLen[CL_ORDER[i]], 3);
    for (let i = 0; i < nr; i++) {
      const s = runs[i] & 31;
      put(clCode[s], clLen[s]);
      if (s >= 16) put(runs[i] >> 5, s === 16 ? 2 : s === 17 ? 3 : 7);
    }
  }
  for (let i = 0; i < nt; i++) {
    const t = token[i];
    if (t < 256) {
      acc |= lc[t] << have;
      have += ll[t];
    } else {
      const l = t & 0xffff, d = t >>> 16, c = LEN_CODE[l], e = DIST_CODE[d];
      acc |= lc[257 + c] << have;
      have += ll[257 + c];
      put((l - LEN_BASE[c]), LEN_EXTRA[c]);
      put(dc[e], dl[e]);
      put(d - DIST_BASE[e], DIST_EXTRA[e]);
    }
    while (have >= 8) { out[o++] = acc; acc >>>= 8; have -= 8; }
  }
  put(lc[256], ll[256]);
  if (have) out[o++] = acc;
  return o;
}

// ---------------------------------------------------------------------------- FLAC

const N = HUNK / 4;                                 // the samples of a hunk in each channel: a frame
const ORDER = 8;                                    // (more coefficients: 0.3% less file, and more work for the console)
const PRECISION = 11;                               // (bits of a coefficient, as libFLAC for frames this long)
const PARTS = 3;                                    // (2^3 partitions at most: 147 samples each)

// The four signals a stereo frame can be made of, two of them: left, right, half the sum, and
// the difference. signal[4 + i] is what one is written with: the residual, folded (0 -1 1 -2...).
const signal = Array.from({ length: 4 }, () => new Int32Array(N));
const residual = Array.from({ length: 4 }, () => new Int32Array(N));
const trial = new Int32Array(N);
const tukey = new Float64Array(N).map((_, i) => {   // (half of it flat, as libFLAC's tukey(0.5))
  const p = N / 4, x = Math.min(i, N - 1 - i);
  return x < p ? 0.5 - 0.5 * Math.cos(Math.PI * x / p) : 1;
});
const plans = Array.from({ length: 4 }, () => ({ kind: 0, order: 0, shift: 0, bits: 0, coef: new Int32Array(ORDER), split: 0, rice: new Int32Array(1 << PARTS) }));
const FIXED = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]];

const lpc = Array.from({ length: ORDER + 1 }, () => new Float64Array(ORDER)), errorOf = new Float64Array(ORDER + 1);
const partSum = new Float64Array(1 << PARTS), bestRice = new Int32Array(1 << PARTS), riceNow = new Int32Array(1 << PARTS);

// The Rice codes for a residual: in how many partitions, and each one's parameter. An estimate
// from their sums chooses; the bits are counted. -> bits; bestSplit and bestRice
let bestSplit = 0;
function rice(u, order) {
  const size = N >> PARTS;
  for (let p = 0, i = order; p < 1 << PARTS; p++) {
    let s = 0;
    for (const end = (p + 1) * size; i < end; i++) s += u[i];
    partSum[p] = s;
  }
  let least = Infinity;
  for (let split = PARTS; split >= 0; split--) {
    let bits = 0;
    for (let p = 0; p < 1 << split; p++) {
      const n = (N >> split) - (p ? 0 : order), s = partSum[p];
      let k = s > n ? 31 - Math.clz32(s / n) : 0, b = Infinity;
      for (let t = k ? k - 1 : 0; t <= k + 1; t++) {
        const e = n * (t + 1) + Math.max(0, s - n * ((1 << t) - 1) / 2) / (1 << t);
        if (e < b) { b = e; riceNow[p] = t; }
      }
      bits += b + 4;
    }
    if (bits < least) { least = bits; bestSplit = split; bestRice.set(riceNow); }
    for (let p = 0; p < 1 << split; p += 2) partSum[p >> 1] = partSum[p] + partSum[p + 1];
  }
  let bits = 6, most = 0;
  for (let p = 0, i = order; p < 1 << bestSplit; p++) {
    const k = bestRice[p], from = i, end = (p + 1) * (N >> bestSplit);
    let s = 0;
    for (; i < end; i++) s += u[i] >>> k;
    bits += s + (end - from) * (k + 1);
    if (k > most) most = k;
  }
  return bits + (most > 14 ? 5 : 4) * (1 << bestSplit);
}

// What linear prediction expects of a signal: the coefficients of each order, up to 8.
function predict(x) {
  let r0 = 0, r1 = 0, r2 = 0, r3 = 0, r4 = 0, r5 = 0, r6 = 0, r7 = 0, r8 = 0;
  let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0;
  for (let i = 0; i < N; i++) {                     // (all at once: a third of the time of one by one)
    const w = x[i] * tukey[i];
    r0 += w * w; r1 += w * a; r2 += w * b; r3 += w * c; r4 += w * d; r5 += w * e; r6 += w * f; r7 += w * g; r8 += w * h;
    h = g; g = f; f = e; e = d; d = c; c = b; b = a; a = w;
  }
  return levinson([r0, r1, r2, r3, r4, r5, r6, r7, r8]);
}
function levinson(autoc) {
  let err = autoc[0];                               // Levinson and Durbin
  const c = lpc[0];
  for (let m = 0; m < ORDER; m++) {
    let r = -autoc[m + 1];
    for (let j = 0; j < m; j++) r -= c[j] * autoc[m - j];
    r /= err;
    c[m] = r;
    let j = 0;
    for (; j < m >> 1; j++) { const t = c[j]; c[j] += r * c[m - 1 - j]; c[m - 1 - j] += r * t; }
    if (m & 1) c[j] += c[j] * r;
    err *= 1 - r * r;
    for (j = 0; j <= m; j++) lpc[m + 1][j] = -c[j];
    errorOf[m + 1] = err;
    if (!(err > 0)) return m + 1;
  }
  return ORDER;
}

// The fixed predictors are differences, up to the fourth ones: the sums of them all, at once. The
// least one says how long a signal will be, near enough to choose which two to write.
const fixedOrder = new Int32Array(4);
function difference(which) {
  const x = signal[which];
  let e0 = 0, e1 = 0, e2 = 0, e3 = 0, e4 = 0;
  let d0 = x[3], d1 = d0 - x[2], d2 = d1 - (x[2] - x[1]), d3 = d2 - (x[2] - 2 * x[1] + x[0]);
  for (let i = 4; i < N; i++) {
    const a = x[i], b = a - d0, c = b - d1, d = c - d2, e = d - d3;
    e0 += a < 0 ? -a : a; e1 += b < 0 ? -b : b; e2 += c < 0 ? -c : c; e3 += d < 0 ? -d : d; e4 += e < 0 ? -e : e;
    d0 = a; d1 = b; d2 = c; d3 = d;
  }
  const least = Math.min(e0, e1, e2, e3, e4);
  fixedOrder[which] = [e0, e1, e2, e3, e4].indexOf(least);
  return Math.log2(least + N);
}

function analyse(which, depth) {
  const x = signal[which], u = residual[which], plan = plans[which];
  let i = 1;
  while (i < N && x[i] === x[0]) i++;
  if (i === N) { plan.kind = 0; plan.order = 0; plan.bits = 8 + depth; return; }
  plan.kind = 1;                                    // as it is, unless something shorter comes
  plan.order = 0;
  plan.bits = 8 + depth * N;

  const order = fixedOrder[which];
  const [f1 = 0, f2 = 0, f3 = 0, f4 = 0] = FIXED[order];
  for (i = order; i < N; i++) {
    const r = x[i] - (f1 ? f1 * x[i - 1] : 0) - (f2 ? f2 * x[i - 2] : 0) - (f3 ? f3 * x[i - 3] : 0) - (f4 ? f4 * x[i - 4] : 0);
    u[i] = r << 1 ^ r >> 31;
  }
  let bits = 8 + depth * order + rice(u, order);
  if (bits < plan.bits) {
    plan.kind = 2; plan.order = order; plan.bits = bits;
    plan.split = bestSplit; plan.rice.set(bestRice);
  }

  // linear prediction: the order that should be the shortest, with its coefficients in 11 bits
  const orders = predict(x);
  let best = 0, expected = Infinity;
  for (let m = 1; m <= orders; m++) {
    const b = Math.max(0, 0.5 * Math.log2(0.5 / N * errorOf[m])) * (N - m) + m * (depth + PRECISION);
    if (b < expected) { expected = b; best = m; }
  }
  if (!best) return;
  let top = 0;
  for (let j = 0; j < best; j++) top = Math.max(top, Math.abs(lpc[best][j]));
  if (!(top > 0)) return;
  const shift = Math.min(15, PRECISION - 2 - Math.floor(Math.log2(top)));
  if (shift < 0) return;
  const max = (1 << PRECISION - 1) - 1, q = new Int32Array(ORDER);
  for (let j = 0, error = 0; j < best; j++) {
    error += lpc[best][j] * (1 << shift);
    q[j] = Math.max(-max - 1, Math.min(max, Math.round(error)));
    error -= q[j];
  }
  const q0 = q[0], q1 = q[1], q2 = q[2], q3 = q[3], q4 = q[4], q5 = q[5], q6 = q[6], q7 = q[7];
  for (i = best; i < N; i++) {
    // (the sum fits in 32 bits: 8 coefficients of 11 bits, samples of 17; before x[0] they are 0)
    let s = Math.imul(q0, x[i - 1]);
    if (i >= 8) {
      s += Math.imul(q1, x[i - 2]) + Math.imul(q2, x[i - 3]) + Math.imul(q3, x[i - 4])
        + Math.imul(q4, x[i - 5]) + Math.imul(q5, x[i - 6]) + Math.imul(q6, x[i - 7]) + Math.imul(q7, x[i - 8]);
    } else for (let j = 1; j < best; j++) s += Math.imul(q[j], x[i - 1 - j]);
    const r = x[i] - (s >> shift);
    trial[i] = r << 1 ^ r >> 31;
  }
  bits = 8 + depth * best + 9 + PRECISION * best + rice(trial, best);
  if (bits < plan.bits) {
    plan.kind = 3; plan.order = best; plan.bits = bits; plan.shift = shift;
    plan.coef.set(q);
    plan.split = bestSplit; plan.rice.set(bestRice);
    u.set(trial);
  }
}

let out = null, at = 0, acc = 0, room = 32;         // the bits being written, from the highest down
function bit(v, n) {                                // (n up to 32)
  if (n < 32) v &= (1 << n) - 1;
  if (n < room) { room -= n; acc |= v << room; return; }
  const over = n - room;
  acc |= v >>> over;
  out[at] = acc >>> 24; out[at + 1] = acc >>> 16; out[at + 2] = acc >>> 8; out[at + 3] = acc;
  at += 4;
  acc = over ? v << (32 - over) : 0;
  room = 32 - over;
}

function subframe(which, depth) {
  const { kind, order, shift, coef, split, rice: ks } = plans[which], x = signal[which], u = residual[which], b = out;
  if (kind === 0) { bit(0, 8); bit(x[0], depth); return; }
  if (kind === 1) { bit(1 << 1, 8); for (let i = 0; i < N; i++) bit(x[i], depth); return; }
  bit((kind === 2 ? 8 + order : 31 + order) << 1, 8);
  for (let i = 0; i < order; i++) bit(x[i], depth);
  if (kind === 3) {
    bit(PRECISION - 1, 4);
    bit(shift, 5);
    for (let i = 0; i < order; i++) bit(coef[i], PRECISION);
  }
  let long = 0;
  for (let p = 0; p < 1 << split; p++) if (ks[p] > 14) long = 1;
  bit(long, 2);
  bit(split, 4);
  for (let p = 0, i = order; p < 1 << split; p++) {
    const k = ks[p], low = (1 << k) - 1;
    bit(k, 4 + long);
    let a = acc, r = room, w = at;                  // (bit(), in place: these are nearly all the bits there are)
    for (const end = (p + 1) * (N >> split); i < end; i++) {
      const v = u[i];
      let n = v >>> k;                              // so many zeros, a one, and the k low bits
      for (; n >= r; r = 32, a = 0) { n -= r; b[w] = a >>> 24; b[w + 1] = a >>> 16; b[w + 2] = a >>> 8; b[w + 3] = a; w += 4; }
      r -= n;
      n = k + 1;
      const x = 1 << k | v & low;
      if (n < r) { r -= n; a |= x << r; continue; }
      n -= r;
      a |= x >>> n;
      b[w] = a >>> 24; b[w + 1] = a >>> 16; b[w + 2] = a >>> 8; b[w + 3] = a;
      w += 4;
      a = n ? x << (32 - n) : 0;
      r = 32 - n;
    }
    acc = a; room = r; at = w;
  }
}

// The hunk's samples (bytes, big endian) as one frame, into b at o. -> its end
function flac(pcm, b, o) {
  const [left, right, mid, side] = signal;
  for (let i = 0, p = 0; i < N; i++, p += 4) {
    const l = (pcm[p] << 8 | pcm[p + 1]) << 16 >> 16, r = (pcm[p + 2] << 8 | pcm[p + 3]) << 16 >> 16;
    left[i] = l; right[i] = r; mid[i] = (l + r) >> 1; side[i] = l - r;
  }
  const l = difference(0), r = difference(1), m = difference(2), s = difference(3);
  const ways = [l + r, l + s, s + r, m + s], way = ways.indexOf(Math.min(...ways));
  const [first, second] = [[0, 1], [0, 3], [3, 1], [2, 3]][way];
  analyse(first, first < 3 ? 16 : 17);
  analyse(second, second < 3 ? 16 : 17);
  out = b; at = o; acc = 0; room = 32;
  bit(0xfff8, 16);                                  // sync; a frame's length in 16 bits, 44.1 kHz
  bit(0x79, 8);
  bit([1, 8, 9, 10][way] << 4 | 4 << 1, 8);         // the channels; 16 bits
  bit(0, 8);                                        // frame 0: every hunk starts again
  bit(N - 1, 16);
  let c = 0;
  for (const v of [0xff, 0xf8, 0x79, [1, 8, 9, 10][way] << 4 | 8, 0, (N - 1) >> 8, (N - 1) & 0xff]) c = CRC8[c ^ v];
  bit(c, 8);
  subframe(first, first < 3 ? 16 : 17);
  subframe(second, second < 3 ? 16 : 17);
  if (room & 7) bit(0, room & 7);
  for (; room < 32; room += 8) { b[at++] = acc >>> 24; acc <<= 8; }
  c = crc16(CRC_FLAC, b, o, at, 0);
  b[at] = c >> 8; b[at + 1] = c;
  return at + 2;
}

// ---------------------------------------------------------------------------- hunks

const NO_SUBCODE = (() => { const b = new Uint8Array(64); return b.slice(0, deflate(new Uint8Array(HUNK_SECTORS * SUBCODE), HUNK_SECTORS * SUBCODE, b, 0)); })();
const small = new Uint8Array(HUNK);

// One hunk, hunk[0..4704) (samples in big endian), into b at o: the shortest of the codecs. Music
// is only tried as FLAC and data only as deflate: the other one never wins there.
// -> its end; hunkKind
let hunkKind = 0;
function encodeHunk(hunk, audio, b, o) {
  let end;
  if (audio) end = flac(hunk, b, o);
  else {
    small.set(hunk);
    let flags = 0;
    for (let i = 0; i < HUNK_SECTORS; i++) {
      const s = i * SECTOR;
      if (!eccRight(hunk, s)) continue;
      flags |= 1 << i;
      small.fill(0, s, s + 12);
      small.fill(0, s + 2076, s + SECTOR);
    }
    end = deflate(small, HUNK, b, o + 3);
    b[o] = flags;
    b[o + 1] = (end - o - 3) >> 8;
    b[o + 2] = end - o - 3;
  }
  hunkKind = audio ? FLAC : ZLIB;
  b.set(NO_SUBCODE, end);
  end += NO_SUBCODE.length;
  if (end - o < HUNK_BYTES) return end;
  hunkKind = RAW;
  b.fill(0, o, o + HUNK_BYTES);
  for (let i = 0; i < HUNK_SECTORS; i++) b.set(hunk.subarray(i * SECTOR, (i + 1) * SECTOR), o + i * FRAME);
  return o + HUNK_BYTES;
}

// A run's sectors [from, from + n), as a .chd holds them: 2352 bytes each (a sector of 2048 at
// its start), samples in big endian, and zeros after the end of the run.
async function readSectors(files, run, from, n) {
  const b = new Uint8Array(n * SECTOR), have = Math.max(0, Math.min(n, run.frames - from));
  const start = run.offset + from * run.size;
  const raw = new Uint8Array(await files[run.file].slice(start, start + have * run.size).arrayBuffer());
  if (run.size === SECTOR) b.set(raw);
  else for (let i = 0; i < have; i++) b.set(raw.subarray(i * run.size, (i + 1) * run.size), i * SECTOR);
  if (run.audio && !run.big) for (let i = 0; i + 1 < raw.length; i += 2) { const t = b[i]; b[i] = b[i + 1]; b[i + 1] = t; }
  return b;
}

// (every track starts on a multiple of four sectors)
const padded = (frames) => (frames + 3) & ~3;
export const discHunks = (disc) => disc.runs.reduce((n, r) => n + padded(r.frames) / HUNK_SECTORS, 0);

// A disc cut in jobs, each of some hunks of one track: {first, run, from, hunks}.
export function* jobs(disc, size = 128) {
  let first = 0;
  for (const run of disc.runs) {
    const hunks = padded(run.frames) / HUNK_SECTORS;
    for (let h = 0; h < hunks; h += size) yield { first: first + h, run, from: h * HUNK_SECTORS, hunks: Math.min(size, hunks - h) };
    first += hunks;
  }
}

// -> {data, sizes, kinds, crcs, marks, raw}: the hunks one after another, and of each its size,
// its kind, the CRC of what it holds and a mark by which an equal one is known; and the sectors
// they were made of
export async function encodeJob(files, job) {
  const raw = await readSectors(files, job.run, job.from, job.hunks * HUNK_SECTORS);
  const data = new Uint8Array(job.hunks * HUNK_BYTES + 1024);
  const sizes = new Uint32Array(job.hunks), kinds = new Uint8Array(job.hunks), crcs = new Uint16Array(job.hunks), marks = new Int32Array(4 * job.hunks);
  let o = 0;
  for (let h = 0; h < job.hunks; h++) {
    const hunk = raw.subarray(h * HUNK, (h + 1) * HUNK), end = encodeHunk(hunk, job.run.audio, data, o);
    sizes[h] = end - o;
    kinds[h] = hunkKind;
    crcs[h] = hunkCrc(hunk);
    mark(data, o, end, marks, 4 * h);
    o = end;
  }
  return { data: data.slice(0, o), sizes, kinds, crcs, marks, raw };
}

// ---------------------------------------------------------------------------- the file

// Bits, from the highest down, as the map has them
class Bits {
  constructor(size) { this.b = new Uint8Array(size); this.n = 0; }
  put(v, bits) { for (let i = bits - 1; i >= 0; i--, this.n++) if (v >>> i & 1) this.b[this.n >> 3] |= 0x80 >> (this.n & 7); }
  bytes() { return this.b.subarray(0, (this.n + 7) >> 3); }
}

const be = (v, bytes) => Uint8Array.from({ length: bytes }, (_, i) => Math.floor(v / 256 ** (bytes - 1 - i)) % 256);
const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const join = (...parts) => { const b = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { b.set(p, o); o += p.length; } return b; };
const bitLength = (v) => 32 - Math.clz32(v);

export class ChdFile {
  constructor(disc, store = new Store()) {
    this.disc = disc;
    this.store = store;
    const n = discHunks(disc);
    this.kinds = new Uint8Array(n);
    this.sizes = new Uint32Array(n);                // (of one that is as another: which)
    this.crcs = new Uint16Array(n);
    this.seen = new Map();
    this.hunks = 0;
    this.sha = new Sha1();                          // of the whole disc, as the .chd sees it
    store.write(new Uint8Array(124));               // (the header, known at the end)
  }

  // The next job's result
  add({ data, sizes, kinds, crcs, marks, raw }) {
    for (let s = 0; s < raw.length; s += SECTOR) this.sha.add(raw.subarray(s, s + SECTOR)).add(NOTHING);
    const pieces = [];
    let o = 0, from = 0;
    for (let h = 0; h < sizes.length; h++, this.hunks++) {
      const mark = `${kinds[h]},${marks[4 * h]},${marks[4 * h + 1]},${marks[4 * h + 2]},${marks[4 * h + 3]}`, same = this.seen.get(mark);
      if (same !== undefined) {
        if (o > from) pieces.push(data.subarray(from, o));
        from = o + sizes[h];
        this.kinds[this.hunks] = SAME;
        this.sizes[this.hunks] = same;
      } else {
        this.seen.set(mark, this.hunks);
        this.kinds[this.hunks] = kinds[h];
        this.sizes[this.hunks] = sizes[h];
        this.crcs[this.hunks] = crcs[h];
      }
      o += sizes[h];
    }
    if (o > from) pieces.push(data.subarray(from, o));
    if (pieces.length) this.store.write(...pieces);
  }

  // The map (chd.cpp, compress_v5_map): for every hunk how it is kept, in a Huffman code with
  // the runs shortened, then the size and the CRC of each. Its place is the sum of the sizes.
  map() {
    const n = this.hunks, { kinds, sizes, crcs } = this;
    let largest = 0, farthest = 0;
    for (let h = 0; h < n; h++) {
      if (kinds[h] < RAW) largest = Math.max(largest, sizes[h]);
      if (kinds[h] === SAME) farthest = Math.max(farthest, sizes[h]);
    }
    const SMALL = 7, LARGE = 8, SAME_AGAIN = 9, SAME_NEXT = 10;
    const symbols = [], freq = new Int32Array(16), len = new Uint8Array(16), code = new Uint8Array(16);
    const put = (s) => { symbols.push(s); freq[s]++; };
    const short = new Uint8Array(n);                // (the kinds, with the two short ways of being as another)
    for (let h = 0, last = 0; h < n; h++) {
      short[h] = kinds[h];
      if (kinds[h] !== SAME) continue;
      if (sizes[h] === last) short[h] = SAME_AGAIN;
      else if (sizes[h] === last + 1) short[h] = SAME_NEXT;
      last = sizes[h];
    }
    for (let h = 0, last = 0; h < n;) {
      let k = 0;
      while (h + k < n && short[h + k] === last) k++;
      h += k;
      while (k) {
        if (k < 3) { put(last); k--; } else if (k <= 18) { put(SMALL); put(k - 3); k = 0; } else {
          const t = Math.min(k, 3 + 16 + 255);
          put(LARGE); put((t - 19) >> 4); put((t - 19) & 15);
          k -= t;
        }
      }
      if (h < n) { last = short[h++]; put(last); }
    }
    codeLengths(freq, 16, 8, len);
    for (let l = 8, start = 0; l; l--) {            // (MAME's codes start with the longest)
      let c = start;
      for (let s = 0; s < 16; s++) if (len[s] === l) code[s] = c++;
      start = c >> 1;
    }
    const sizeBits = bitLength(largest), sameBits = bitLength(farthest);
    const b = new Bits(64 + symbols.length + n * 6);
    for (let i = 0; i < 16;) {                      // the code's lengths, the runs shortened
      let k = 1;
      while (i + k < 16 && len[i + k] === len[i]) k++;
      const l = len[i];
      i += k;
      if (l === 1) for (; k; k--) { b.put(1, 4); b.put(1, 4); }
      for (; k >= 3; k -= Math.min(18, k)) { b.put(1, 4); b.put(l, 4); b.put(Math.min(18, k) - 3, 4); }
      for (; k > 0; k--) b.put(l, 4);
    }
    for (const s of symbols) b.put(code[s], len[s]);
    for (let h = 0; h < n; h++) {
      if (kinds[h] < RAW) b.put(sizes[h], sizeBits);
      if (short[h] === SAME) b.put(sizes[h], sameBits);
      if (kinds[h] !== SAME) b.put(crcs[h], 16);
    }
    // (its own CRC is of the map spread out, 12 bytes a hunk)
    let c = 0xffff, place = 124;
    const entry = new Uint8Array(12);
    for (let h = 0; h < n; h++) {
      const same = kinds[h] === SAME;
      entry[0] = kinds[h];
      entry.set(be(same ? 0 : sizes[h], 3), 1);
      entry.set(be(same ? sizes[h] : place, 6), 4);
      entry[10] = crcs[h] >> 8; entry[11] = crcs[h];
      c = crc16(CCITT, entry, 0, 12, c);
      if (!same) place += sizes[h];
    }
    const bytes = b.bytes();
    return join(be(bytes.length, 4), be(124, 6), be(c, 2), [sizeBits, sameBits, 0, 0], bytes);
  }

  finish() {
    const meta = this.disc.tracks.map((t) => {
      // ("V": the pause is in the file, the first sectors of the track)
      const pause = t.pregap ? (t.pregapInFile ? "V" : "") + t.type : "MODE1";
      return ascii(`TRACK:${t.number} TYPE:${t.type} SUBTYPE:NONE FRAMES:${t.frames} PREGAP:${t.pregap} PGTYPE:${pause} PGSUB:NONE POSTGAP:${t.postgap}\0`);
    });
    const metaAt = this.store.size, rawSha1 = this.sha.done();
    let mapAt = metaAt;
    const entries = meta.map((m, i) => {
      mapAt += 16 + m.length;
      return join(ascii("CHT2"), [1], be(m.length, 3), be(i === meta.length - 1 ? 0 : mapAt, 8), m);
    });
    const sums = meta.map((m) => join(ascii("CHT2"), sha1(m))).sort((a, b) => { let i = 0; while (i < 23 && a[i] === b[i]) i++; return a[i] - b[i]; });
    const header = join(ascii("MComprHD"), be(124, 4), be(5, 4), ascii("cdzlcdfl"), be(0, 8),
      be(this.hunks * HUNK_BYTES, 8), be(mapAt, 8), be(metaAt, 8), be(HUNK_BYTES, 4), be(FRAME, 4),
      rawSha1, sha1(join(rawSha1, ...sums)), new Uint8Array(20));
    this.store.write(...entries, this.map());
    return this.store.end(header);
  }
}
