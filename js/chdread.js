/* A .chd of a CD read back as the disc it holds: what js/disc.js needs to make it again with the
 * blocks the Mega-CD core takes, when it has chdman's usual ones (eight sectors) or another
 * size. Version 5 of the format (chdman 0.146 and later), its CD codecs LZMA, deflate and FLAC,
 * and blocks kept as they are; not Zstandard, nor a .chd that needs a parent.
 *
 *   openChd(blob)          -> info, plain data (it goes to the workers): {tracks, starts, ...};
 *                             or {error}: in a few words, why not
 *   new ChdDisc(blob, info) the disc's sectors as one file of 2352 bytes each, the music in big
 *                           endian (.size, .slice(from, to).arrayBuffer()), as js/chd.js reads a
 *                           .bin. Every block is checked against its CRC-16.
 *
 * After MAME's chd.cpp, chdcodec.cpp, huffman.cpp and cdrom.cpp (BSD-3-Clause, Aaron Giles), RFC
 * 1951 and the FLAC format's description (Xiph.Org); no code of theirs.
 */
import { lzmaBlock } from "./7z.js";
import { crcCcitt, eccMake } from "./chd.js";

const SECTOR = 2352, SUBCODE = 96, FRAME = SECTOR + SUBCODE;
const NONE = 4, SELF = 5, PARENT = 6;               // how a hunk is kept, after the codecs 0-3
const CODECS = ["cdlz", "cdzl", "cdfl"];
const damaged = (what = "damaged") => new Error(`.chd: ${what}`);
const latin = (b) => String.fromCharCode(...b);
const be = (b, o, n) => { let v = 0; for (let i = 0; i < n; i++) v = v * 256 + b[o + i]; return v; };
const bytesOf = async (blob, from, to) => new Uint8Array(await blob.slice(from, to).arrayBuffer());

// ---------------------------------------------------------------------------- the file

export async function openChd(blob) {
  const h = await bytesOf(blob, 0, 124);
  if (h.length < 16 || latin(h.subarray(0, 8)) !== "MComprHD") return { error: "not a .chd" };
  const version = be(h, 12, 4);
  if (version !== 5) return { error: `version ${version} of the format: chdman 0.146 or later makes it again` };
  if (h.subarray(104, 124).some((x) => x)) return { error: "it needs a parent .chd" };
  const codecs = [0, 1, 2, 3].map((i) => latin(h.subarray(16 + 4 * i, 20 + 4 * i)).replace(/\0+$/, ""));
  const odd = codecs.find((c) => c && !CODECS.includes(c));
  if (odd) return { error: `compressed with ${odd === "cdzs" ? "Zstandard (cdzs)" : odd}` };
  const logical = be(h, 32, 8), mapAt = be(h, 40, 8), metaAt = be(h, 48, 8), hunkBytes = be(h, 56, 4), unit = be(h, 60, 4);
  if (unit !== FRAME || !hunkBytes || hunkBytes % FRAME) return { error: "not a CD" };
  if (Math.max(mapAt, metaAt) >= blob.size) return { error: "the file is not whole: shorter than it says" };
  const hunks = Math.ceil(logical / hunkBytes);
  const tracks = await readTracks(blob, metaAt);
  if (tracks.error) return tracks;
  const map = codecs[0] ? await readMap(blob, mapAt, hunks, hunkBytes) : await plainMap(blob, mapAt, hunks, hunkBytes);
  if (map.kinds.includes(PARENT)) return { error: "it needs a parent .chd" };
  // (every track begins on a multiple of four sectors)
  const starts = [];
  let frames = 0;
  for (const t of tracks) { starts.push(frames); frames += (t.frames + 3) & ~3; }
  if (frames * FRAME > hunks * hunkBytes) return { error: "shorter than its tracks" };
  return { codecs, hunkBytes, hunks, frames: hunks * hunkBytes / FRAME, tracks, starts, ...map };
}

// The tracks, as chdman notes them: "TRACK:1 TYPE:MODE1_RAW SUBTYPE:NONE FRAMES:..."
async function readTracks(blob, at) {
  const tracks = [];
  for (let n = 0; at && n < 1000; n++) {
    const e = await bytesOf(blob, at, at + 16), tag = latin(e.subarray(0, 4)), size = be(e, 5, 3);
    if (/^CHG[TD]$/.test(tag)) return { error: "a GD-ROM" };
    if (tag === "CHT2" || tag === "CHTR") {
      const text = latin(await bytesOf(blob, at + 16, at + 16 + size)).replace(/\0.*$/s, "");
      const m = /TRACK:(\d+) TYPE:(\S+) SUBTYPE:(\S+) FRAMES:(\d+)(?: PREGAP:(\d+) PGTYPE:(\S+) PGSUB:(\S+) POSTGAP:(\d+))?/.exec(text);
      if (!m) throw damaged();
      tracks.push({ number: +m[1], type: m[2], frames: +m[4], pregap: +(m[5] || 0), pregapInFile: /^V/.test(m[6] || ""), postgap: +(m[8] || 0) });
    }
    at = be(e, 8, 8);
  }
  if (!tracks.length) return { error: "no CD tracks in it" };
  tracks.sort((a, b) => a.number - b.number);
  return tracks;
}

// The map of a .chd with nothing compressed: where each hunk is, in hunks (0: zeros)
async function plainMap(blob, at, hunks, hunkBytes) {
  const b = await bytesOf(blob, at, at + 4 * hunks), kinds = new Uint8Array(hunks).fill(NONE);
  const offsets = new Float64Array(hunks), lengths = new Uint32Array(hunks).fill(hunkBytes), crcs = new Int32Array(hunks).fill(-1);
  for (let i = 0; i < hunks; i++) { offsets[i] = be(b, 4 * i, 4) * hunkBytes; if (!offsets[i]) lengths[i] = 0; }
  return { kinds, offsets, lengths, crcs };
}

// Bits, from the highest of each byte down
class Bits {
  constructor(b) { this.b = b; this.p = 0; }
  read(n) {
    let v = 0;
    for (let i = 0; i < n; i++, this.p++) v = v * 2 + (this.b[this.p >> 3] >> (7 - (this.p & 7)) & 1);
    return v;
  }
}

// The map (chd.cpp, decompress_v5_map): a Huffman code says how each hunk is kept, the runs
// shortened; then the size and CRC of each, or which one it is the same as. -> kinds (0-5),
// offsets (of SELF: the hunk it is), lengths and crcs (-1: none to check)
async function readMap(blob, at, hunks, hunkBytes) {
  const head = await bytesOf(blob, at, at + 16);
  const size = be(head, 0, 4), first = be(head, 4, 6), crc = be(head, 10, 2), sizeBits = head[12], selfBits = head[13], parentBits = head[14];
  const bits = new Bits(await bytesOf(blob, at + 16, at + 16 + size + 8));
  // the code: the lengths of its 16 symbols, the runs shortened
  const len = new Uint8Array(16);
  for (let s = 0; s < 16;) {
    let l = bits.read(4);
    if (l !== 1) { len[s++] = l; continue; }
    l = bits.read(4);
    if (l === 1) { len[s++] = 1; continue; }
    for (let k = bits.read(4) + 3; k-- && s < 16;) len[s++] = l;
  }
  const histo = new Int32Array(33), codes = new Map();
  for (const l of len) if (l) histo[l]++;
  for (let l = 32, start = 0; l > 0; l--) { const next = (start + histo[l]) >> 1; histo[l] = start; start = next; }
  for (let s = 0; s < 16; s++) if (len[s]) codes.set(len[s] << 16 | histo[len[s]]++, s);
  const symbol = () => {
    for (let l = 1, c = 0; l <= 16; l++) {
      c = c << 1 | bits.read(1);
      const s = codes.get(l << 16 | c);
      if (s !== undefined) return s;
    }
    throw damaged();
  };
  const kinds = new Uint8Array(hunks);
  for (let h = 0, last = 0, again = 0; h < hunks; h++) {
    if (again) { kinds[h] = last; again--; continue; }
    const s = symbol();
    if (s === 7) { kinds[h] = last; again = 2 + symbol(); } else if (s === 8) { kinds[h] = last; again = 2 + 16 + 16 * symbol(); again += symbol(); } else kinds[h] = last = s;
  }
  const offsets = new Float64Array(hunks), lengths = new Uint32Array(hunks), crcs = new Int32Array(hunks).fill(-1);
  const entry = new Uint8Array(12);
  let place = first, lastSelf = 0, lastParent = 0, check = 0xffff;
  for (let h = 0; h < hunks; h++) {
    let k = kinds[h], length = 0, offset = 0, c = -1;
    if (k < NONE) { length = bits.read(sizeBits); offset = place; place += length; c = bits.read(16); }
    else if (k === NONE) { length = hunkBytes; offset = place; place += length; c = bits.read(16); }
    else if (k === SELF) offset = lastSelf = bits.read(selfBits);
    else if (k === PARENT) offset = lastParent = bits.read(parentBits);
    else if (k === 9 || k === 10) { if (k === 10) lastSelf++; offset = lastSelf; k = SELF; }
    else if (k === 11) { offset = lastParent = h * hunkBytes / FRAME; k = PARENT; }
    else if (k === 12 || k === 13) { if (k === 13) lastParent += hunkBytes / FRAME; offset = lastParent; k = PARENT; }
    else throw damaged();
    kinds[h] = k; offsets[h] = offset; lengths[h] = length; crcs[h] = c;
    // (the map's own CRC is of it spread out, 12 bytes a hunk)
    entry[0] = k;
    for (let i = 0; i < 3; i++) entry[1 + i] = Math.floor(length / 256 ** (2 - i)) % 256;
    for (let i = 0; i < 6; i++) entry[4 + i] = Math.floor(offset / 256 ** (5 - i)) % 256;
    entry[10] = c >> 8 & 0xff; entry[11] = c & 0xff;
    if (c < 0) entry[10] = entry[11] = 0;
    check = crcCcitt(entry, 0, 12, check);
    if (k === SELF && offset >= h) throw damaged();
  }
  if (check !== crc) throw damaged("its map is damaged");
  return { kinds, offsets, lengths, crcs };
}

// ---------------------------------------------------------------------------- deflate (RFC 1951)

const LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

// A code as counts of each length and its symbols in order (as zlib's puff.c keeps it)
const code = () => ({ count: new Int16Array(16), symbol: new Int16Array(320) });
function makeCode(h, lengths, n) {
  h.count.fill(0);
  for (let s = 0; s < n; s++) h.count[lengths[s]]++;
  const offs = new Int16Array(16);
  for (let l = 1; l < 15; l++) offs[l + 1] = offs[l] + h.count[l];
  for (let s = 0; s < n; s++) if (lengths[s]) h.symbol[offs[lengths[s]]++] = s;
}
const FIXED_L = code(), FIXED_D = code(), dynL = code(), dynD = code(), lens = new Uint8Array(320);
makeCode(FIXED_L, Uint8Array.from({ length: 288 }, (_, s) => (s < 144 ? 8 : s < 256 ? 9 : s < 280 ? 7 : 8)), 288);
makeCode(FIXED_D, new Uint8Array(30).fill(5), 30);

// src[from, to) inflated into out, which it fills exactly
function inflate(src, from, to, out) {
  let p = from, buf = 0, have = 0, o = 0;
  const need = (n) => {
    while (have < n) { if (p >= to + 4) throw damaged(); buf |= (p < to ? src[p] : 0) << have; p++; have += 8; }
  };
  const bits = (n) => { need(n); const v = buf & ((1 << n) - 1); buf >>>= n; have -= n; return v; };
  const decode = (h) => {
    let c = 0, first = 0, index = 0;
    for (let l = 1; l < 16; l++) {
      need(1);
      c |= buf & 1; buf >>>= 1; have--;
      const n = h.count[l];
      if (c - n < first) return h.symbol[index + c - first];
      index += n; first = (first + n) << 1; c <<= 1;
    }
    throw damaged();
  };
  for (let last = 0; !last;) {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      p -= have >> 3;                               // (to a byte: whole ones read ahead go back; then its length, as it is)
      buf = 0; have = 0;
      const n = src[p] | src[p + 1] << 8;
      p += 4;
      if (o + n > out.length || p + n > to) throw damaged();
      out.set(src.subarray(p, p + n), o);
      p += n; o += n;
      continue;
    }
    let L = FIXED_L, D = FIXED_D;
    if (type === 2) {
      const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4;
      lens.fill(0, 0, 19);
      for (let i = 0; i < nc; i++) lens[ORDER[i]] = bits(3);
      makeCode(dynL, lens, 19);
      const all = new Uint8Array(nl + nd);
      for (let i = 0; i < nl + nd;) {
        const s = decode(dynL);
        if (s < 16) { all[i++] = s; continue; }
        let v = 0, k;
        if (s === 16) { if (!i) throw damaged(); v = all[i - 1]; k = 3 + bits(2); } else k = s === 17 ? 3 + bits(3) : 11 + bits(7);
        if (i + k > nl + nd) throw damaged();
        while (k--) all[i++] = v;
      }
      makeCode(dynL, all, nl);
      makeCode(dynD, all.subarray(nl), nd);
      L = dynL; D = dynD;
    } else if (type !== 1) throw damaged();
    for (;;) {
      let s = decode(L);
      if (s < 256) { if (o >= out.length) throw damaged(); out[o++] = s; continue; }
      if (s === 256) break;
      s -= 257;
      if (s >= 29) throw damaged();
      const n = LBASE[s] + bits(LEXT[s]), d = decode(D);
      if (d >= 30) throw damaged();
      const dist = DBASE[d] + bits(DEXT[d]);
      if (dist > o || o + n > out.length) throw damaged();
      for (let i = 0; i < n; i++, o++) out[o] = out[o - dist];
    }
  }
  if (o !== out.length) throw damaged();
}

// ---------------------------------------------------------------------------- FLAC

let fb = null, fp = 0;                              // the bytes, and where we are in them, in bits
function bits(n) {
  let v = 0;
  while (n > 0) {
    const left = 8 - (fp & 7), k = n < left ? n : left;
    v = v * (1 << k) + ((fb[fp >> 3] >> (left - k)) & ((1 << k) - 1));
    fp += k; n -= k;
  }
  return v;
}
const signed = (n) => { const v = bits(n); return n && v >= 2 ** (n - 1) ? v - 2 ** n : v; };
function zeros() {                                  // how many zeros before the next one
  let n = 0;
  for (;;) {
    if ((fp >> 3) >= fb.length) throw damaged();
    const byte = fb[fp >> 3] << (fp & 7) & 0xff;
    if (byte) { const z = Math.clz32(byte) - 24; fp += z + 1; return n + z; }
    n += 8 - (fp & 7);
    fp = (fp | 7) + 1;
  }
}

const FIXED = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]];
const chan = [new Int32Array(65536), new Int32Array(65536)];

function residual(x, n, order) {
  const method = bits(2);
  if (method > 1) throw damaged();
  const parts = bits(4), escape = method ? 31 : 15, each = n >> parts;
  if (each << parts !== n || each < order) throw damaged();
  for (let p = 0, i = order; p < 1 << parts; p++) {
    const k = bits(method ? 5 : 4), end = (p + 1) * each;
    if (k === escape) { const w = bits(5); for (; i < end; i++) x[i] = signed(w); continue; }
    const scale = 2 ** k;
    for (; i < end; i++) {
      const u = zeros() * scale + bits(k);
      x[i] = u % 2 ? -(u + 1) / 2 : u / 2;
    }
  }
}

function subframe(x, n, depth) {
  if (bits(1)) throw damaged();
  const type = bits(6);
  let wasted = 0;
  if (bits(1)) { wasted = zeros() + 1; depth -= wasted; }
  if (type === 0) { x.fill(signed(depth), 0, n); }
  else if (type === 1) { for (let i = 0; i < n; i++) x[i] = signed(depth); }
  else if (type >= 8 && type <= 12) {
    const order = type - 8, c = FIXED[order];
    for (let i = 0; i < order; i++) x[i] = signed(depth);
    residual(x, n, order);
    for (let i = order; i < n; i++) { let s = 0; for (let j = 0; j < order; j++) s += c[j] * x[i - 1 - j]; x[i] += s; }
  } else if (type >= 32) {
    const order = type - 31;
    for (let i = 0; i < order; i++) x[i] = signed(depth);
    const precision = bits(4) + 1, shift = signed(5);
    if (precision === 16 || shift < 0) throw damaged();
    const q = [];
    for (let j = 0; j < order; j++) q.push(signed(precision));
    residual(x, n, order);
    const scale = 2 ** shift;
    for (let i = order; i < n; i++) { let s = 0; for (let j = 0; j < order; j++) s += q[j] * x[i - 1 - j]; x[i] += Math.floor(s / scale); }
  } else throw damaged();
  if (wasted) for (let i = 0; i < n; i++) x[i] *= 2 ** wasted;
}

// FLAC frames (no stream header: a .chd has none) from b at o, until `samples` stereo samples are
// in out as 16-bit numbers in big endian. -> where the frames end
function unflac(b, o, out, samples) {
  fb = b; fp = o * 8;
  for (let done = 0; done < samples;) {
    if (bits(15) !== 0x7ffc) throw damaged();
    bits(1);
    const sizeCode = bits(4), rateCode = bits(4), assign = bits(4), depthCode = bits(3);
    bits(1);
    let first = bits(8);                            // (its number, in the UTF-8 way)
    for (let more = first < 0x80 ? 0 : Math.clz32(~(first << 24)) - 1; more > 0; more--) bits(8);
    let n = sizeCode === 1 ? 192 : sizeCode <= 5 ? 576 << (sizeCode - 2) : sizeCode >= 8 ? 256 << (sizeCode - 8) : 0;
    if (sizeCode === 6) n = bits(8) + 1; else if (sizeCode === 7) n = bits(16) + 1;
    if (rateCode === 12) bits(8); else if (rateCode === 13 || rateCode === 14) bits(16);
    bits(8);                                        // (the header's CRC-8: the hunk's CRC is checked)
    if (!n || n > 65535 || assign > 10 || (depthCode !== 0 && depthCode !== 4) || done + n > samples || (assign < 8 && assign !== 1)) throw damaged();
    const [a, c] = chan;
    subframe(a, n, assign === 9 ? 17 : 16);
    subframe(c, n, assign === 8 || assign === 10 ? 17 : 16);
    for (let i = 0, p = 4 * done; i < n; i++, p += 4) {
      let l = a[i], r = c[i];
      if (assign === 8) r = l - r;                  // left, side
      else if (assign === 9) { l = l + r; }         // side, right
      else if (assign === 10) { const m = a[i] * 2 + (c[i] & 1); l = (m + c[i]) >> 1; r = (m - c[i]) >> 1; }
      out[p] = l >> 8; out[p + 1] = l; out[p + 2] = r >> 8; out[p + 3] = r;
    }
    fp = (fp + 7) & ~7;
    fp += 16;                                       // (its CRC-16)
    done += n;
  }
  return fp >> 3;
}

// ---------------------------------------------------------------------------- the disc

export class ChdDisc {
  constructor(blob, info) {
    this.blob = blob;
    this.info = info;
    this.size = info.frames * SECTOR;
  }

  slice(from, to) { return { arrayBuffer: () => this.read(from, Math.min(to, this.size)) }; }

  async read(from, to) {
    const out = new Uint8Array(Math.max(0, to - from));
    if (!out.length) return out.buffer;
    const per = this.info.hunkBytes / FRAME, h0 = Math.floor(from / SECTOR / per), h1 = Math.floor((to - 1) / SECTOR / per);
    const got = await this.hunks(h0, h1);
    for (let h = h0; h <= h1; h++) {
      const base = h * per * SECTOR, s = Math.max(from, base), e = Math.min(to, base + per * SECTOR);
      out.set(got[h - h0].subarray(s - base, e - base), s - from);
    }
    return out.buffer;
  }

  // Hunks h0 to h1, their sectors without the subcode: the bytes of them all read at once
  async hunks(h0, h1) {
    const { kinds, offsets, lengths } = this.info;
    let lo = Infinity, hi = 0;
    for (let h = h0; h <= h1; h++) if (kinds[h] <= NONE && lengths[h]) { lo = Math.min(lo, offsets[h]); hi = Math.max(hi, offsets[h] + lengths[h]); }
    const b = hi > lo ? await bytesOf(this.blob, lo, hi) : null, got = [];
    for (let h = h0; h <= h1; h++) {
      if (kinds[h] === SELF) got.push(offsets[h] >= h0 ? got[offsets[h] - h0] : await this.one(offsets[h]));
      else got.push(this.decode(h, b && b.subarray(offsets[h] - lo, offsets[h] - lo + lengths[h])));
    }
    return got;
  }

  async one(h) {
    this.cache = this.cache || new Map();
    let s = this.cache.get(h);
    if (!s) {
      const { kinds, offsets, lengths } = this.info;
      s = kinds[h] === SELF ? await this.one(offsets[h]) : this.decode(h, await bytesOf(this.blob, offsets[h], offsets[h] + lengths[h]));
      if (this.cache.size > 32) this.cache.clear();
      this.cache.set(h, s);
    }
    return s;
  }

  // One hunk: its sectors, 2352 bytes each, and its subcode, checked with its CRC together
  decode(h, packed) {
    try { return this.unpack(h, packed); } catch { throw damaged(`hunk ${h} is damaged`); }
  }

  unpack(h, packed) {
    const { kinds, crcs, hunkBytes, codecs } = this.info, frames = hunkBytes / FRAME;
    const base = new Uint8Array(frames * SECTOR), sub = new Uint8Array(frames * SUBCODE), kind = kinds[h];
    if (kind === NONE) {
      if (packed && packed.length) for (let f = 0; f < frames; f++) {
        base.set(packed.subarray(f * FRAME, f * FRAME + SECTOR), f * SECTOR);
        sub.set(packed.subarray(f * FRAME + SECTOR, (f + 1) * FRAME), f * SUBCODE);
      }
    } else if (codecs[kind] === "cdfl") {
      const end = unflac(packed, 0, base, frames * SECTOR / 4);
      inflate(packed, end, packed.length, sub);
    } else if (codecs[kind] === "cdlz" || codecs[kind] === "cdzl") {
      const flags = (frames + 7) >> 3, wide = hunkBytes < 65536 ? 2 : 3, size = be(packed, flags, wide), start = flags + wide;
      if (codecs[kind] === "cdlz") base.set(lzmaBlock(packed.subarray(start, start + size), 93, base.length));
      else inflate(packed, start, start + size, base);
      inflate(packed, start + size, packed.length, sub);
      for (let f = 0; f < frames; f++) if (packed[f >> 3] >> (f & 7) & 1) eccMake(base, f * SECTOR);
    } else throw damaged();
    if (crcs[h] >= 0) {
      let c = 0xffff;
      for (let f = 0; f < frames; f++) c = crcCcitt(sub, f * SUBCODE, (f + 1) * SUBCODE, crcCcitt(base, f * SECTOR, (f + 1) * SECTOR, c));
      if (c !== crcs[h]) throw damaged(`hunk ${h} is damaged`);
    }
    return base;
  }
}
