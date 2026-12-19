/* A .7z, turned into a .zip with nothing compressed in it: the page already knows what to do
 * with a .zip, whatever game is inside, and can read any part of this one without unpacking.
 *
 *   toZip(read, size, store, tick)  -> the .zip, a Blob. read(from, to): the .7z's bytes, at once
 *                                      (a worker can); store: where it is written (js/scratch.js);
 *                                      tick(0..1). Throws if it cannot be opened
 *
 * It knows the ways 7-Zip packs unless told otherwise: LZMA, LZMA2 and nothing at all, behind
 * its filters for programs (BCJ, BCJ2) and for sound (Delta). Not a password, nor PPMd, BZip2,
 * Deflate or the filters of other processors. Written after the format's own description
 * (7zFormat.txt and the LZMA specification, Igor Pavlov, public domain).
 */

const damaged = () => new Error("damaged");
const cannot = (what) => new Error(`not supported: ${what}`);
const latin = (b) => String.fromCharCode(...b);

// ---------------------------------------------------------------------------- CRC-32

const CRC = Array.from({ length: 4 }, () => new Int32Array(256));
for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; CRC[0][i] = c; }
for (let k = 1; k < 4; k++) for (let i = 0; i < 256; i++) CRC[k][i] = CRC[0][CRC[k - 1][i] & 255] ^ CRC[k - 1][i] >>> 8;

// (c: what it gave for the bytes before, or 0)
function crc32(b, c = 0) {
  const [t0, t1, t2, t3] = CRC;
  let i = 0;
  c = ~c;
  for (const end = b.length - 3; i < end; i += 4) {
    c ^= b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24;
    c = t3[c & 255] ^ t2[c >>> 8 & 255] ^ t1[c >>> 16 & 255] ^ t0[c >>> 24];
  }
  for (; i < b.length; i++) c = t0[(c ^ b[i]) & 255] ^ c >>> 8;
  return ~c >>> 0;
}

// ---------------------------------------------------------------------------- LZMA

// Where each kind of probability begins
const IS_MATCH = 0, IS_REP = 192, IS_REP0 = 204, IS_REP1 = 216, IS_REP2 = 228, IS_REP0_LONG = 240, SLOT = 432, SPEC = 688, ALIGN = 804,
  LENGTH = 820, REP_LENGTH = 1334, LITERAL = 1848;

// A stream of a .7z, decoded into `sink`, {write(bytes)}: the bytes are only there while it lasts
class Lzma {
  constructor(read, from, to, dictionary, size, sink) {
    Object.assign(this, { read, at: from, to, sink });
    this.b = new Uint8Array(0); this.p = 0; this.safe = -1;        // the packed bytes: at, in the file, is where b begins
    // (a window as big as the dictionary, or as everything there is; never too small to write well)
    this.win = new Uint8Array(Math.min(size, Math.max(dictionary, 1 << 22)));
    this.w = 0; this.sent = 0; this.pos = 0; this.full = false;                    // pos: bytes since the dictionary was emptied
    this.probs = null; this.lc = this.lp = this.pb = 0;
    this.range = this.code = this.state = 0;
    this.reps = [0, 0, 0, 0];
  }

  // More packed bytes; there are always 32 more than what one step can take, zeros at the end
  fill() {
    const PIECE = 1 << 20;
    this.at += this.p;
    this.p = 0;
    if (this.at > this.to + 32) throw damaged();
    const piece = this.read(Math.min(this.at, this.to), Math.min(this.at + PIECE, this.to));
    if (this.at + piece.length < this.to) this.b = piece;
    else { this.b = new Uint8Array(piece.length + 96); this.b.set(piece); }
    this.safe = this.b.length - 32;
  }

  byte() { if (this.p > this.safe) this.fill(); return this.b[this.p++]; }

  seek(to) { this.p = to - this.at; if (this.p > this.b.length) { this.at = to; this.p = 0; this.safe = -1; } }

  props(v) {
    if (v >= 225) throw damaged();
    this.lc = v % 9; v = (v - this.lc) / 9;
    this.lp = v % 5; this.pb = (v - this.lp) / 5;
    const n = LITERAL + (0x300 << this.lc + this.lp);
    if (!this.probs || this.probs.length !== n) this.probs = new Uint16Array(n);
  }

  reset() { if (!this.probs) throw damaged(); this.probs.fill(1024); this.state = 0; this.reps = [0, 0, 0, 0]; }

  start() {
    if (this.byte() !== 0) throw damaged();
    this.range = -1;
    this.code = this.byte() << 24 | this.byte() << 16 | this.byte() << 8 | this.byte();
  }

  flush() {
    if (this.w > this.sent) this.sink.write(this.win.subarray(this.sent, this.w));
    this.sent = this.w;
    if (this.w < this.win.length) return;
    this.w = this.sent = 0;
    if (this.pos >= this.win.length) this.full = true;
  }

  // n bytes that are as they were
  copy(n) {
    while (n > 0) {
      if (this.p > this.safe) this.fill();
      const k = Math.min(n, this.safe - this.p + 1, this.win.length - this.w);
      this.win.set(this.b.subarray(this.p, this.p + k), this.w);
      this.p += k; this.w += k; this.pos += k; n -= k;
      if (this.w === this.win.length) this.flush();
    }
  }

  // n bytes more. (Everything in variables of its own, and each bit written out: it is what
  // makes it fast. `range` and `code` are 32-bit numbers without sign in ones with it. The bits
  // of a byte can hardly be guessed, so there is no "if" for them: `zero` is -1 for a 0, 0 for a 1.)
  run(n) {
    const { win, probs, lc } = this, size = win.length, posMask = (1 << this.pb) - 1, litMask = (1 << this.lp) - 1;
    let { b, p, safe, range, code, state, w, pos, full } = this, [rep0, rep1, rep2, rep3] = this.reps;
    while (n > 0) {
      if (p > safe) { Object.assign(this, { p, w, pos }); this.flush(); this.fill(); ({ b, p, safe } = this); }
      const posState = pos & posMask;
      let i = IS_MATCH + (state << 4) + posState, v = probs[i], bound = Math.imul(range >>> 11, v);
      if (code >>> 0 < bound >>> 0) {                                             // a byte
        range = bound; probs[i] = v + (2048 - v >> 5);
        if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
        const before = pos || full ? win[(w || size) - 1] : 0;
        const base = LITERAL + 0x300 * (((pos & litMask) << lc) + (before >> 8 - lc));
        let s = 1;
        if (state >= 7) {                                                         // (after a match: near the byte that followed it there)
          let near = win[w > rep0 ? w - rep0 - 1 : w - rep0 - 1 + size], off = 0x100;
          do {
            near <<= 1;
            i = base + off + (near & off) + s; v = probs[i]; bound = Math.imul(range >>> 11, v);
            const less = code - bound | 0, zero = (~code & bound | ~(code ^ bound) & less) >> 31;
            range = range - bound | 0; range ^= (range ^ bound) & zero;
            code = less + (bound & zero) | 0;
            probs[i] = v - (v + (zero & -2017) >> 5);
            s = s << 1 | zero + 1;
            off &= near ^ zero;
            if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
          } while (s < 0x100);
        } else {
          do {
            i = base + s; v = probs[i]; bound = Math.imul(range >>> 11, v);
            const less = code - bound | 0, zero = (~code & bound | ~(code ^ bound) & less) >> 31;
            range = range - bound | 0; range ^= (range ^ bound) & zero;
            code = less + (bound & zero) | 0;
            probs[i] = v - (v + (zero & -2017) >> 5);
            s = s << 1 | zero + 1;
            if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
          } while (s < 0x100);
        }
        win[w++] = s;
        pos = pos + 1 | 0;
        n--;
        state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
        if (w === size) { this.w = w; this.pos = pos; this.flush(); w = 0; full = this.full; }
        continue;
      }
      range = range - bound | 0; code = code - bound | 0; probs[i] = v - (v >> 5);
      if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
      let lengths = LENGTH;
      i = IS_REP + state; v = probs[i]; bound = Math.imul(range >>> 11, v);
      const fresh = code >>> 0 < bound >>> 0;
      if (fresh) { range = bound; probs[i] = v + (2048 - v >> 5); }
      else { range = range - bound | 0; code = code - bound | 0; probs[i] = v - (v >> 5); }
      if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
      let len = 0;
      if (!fresh) {                                                               // from one of the last four places
        if (!pos && !full) throw damaged();
        lengths = REP_LENGTH;
        i = IS_REP0 + state; v = probs[i]; bound = Math.imul(range >>> 11, v);
        if (code >>> 0 < bound >>> 0) {
          range = bound; probs[i] = v + (2048 - v >> 5);
          if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
          i = IS_REP0_LONG + (state << 4) + posState; v = probs[i]; bound = Math.imul(range >>> 11, v);
          if (code >>> 0 < bound >>> 0) { range = bound; probs[i] = v + (2048 - v >> 5); len = 1; }       // (one byte)
          else { range = range - bound | 0; code = code - bound | 0; probs[i] = v - (v >> 5); }
          if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
        } else {
          range = range - bound | 0; code = code - bound | 0; probs[i] = v - (v >> 5);
          if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
          let far = rep1;
          i = IS_REP1 + state; v = probs[i]; bound = Math.imul(range >>> 11, v);
          if (code >>> 0 < bound >>> 0) { range = bound; probs[i] = v + (2048 - v >> 5); }
          else {
            range = range - bound | 0; code = code - bound | 0; probs[i] = v - (v >> 5);
            if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
            far = rep2;
            i = IS_REP2 + state; v = probs[i]; bound = Math.imul(range >>> 11, v);
            if (code >>> 0 < bound >>> 0) { range = bound; probs[i] = v + (2048 - v >> 5); }
            else { range = range - bound | 0; code = code - bound | 0; probs[i] = v - (v >> 5); far = rep3; rep3 = rep2; }
            rep2 = rep1;
          }
          if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
          rep1 = rep0;
          rep0 = far;
        }
      }
      if (len) state = state < 7 ? 9 : 11;
      else {                                                                      // how long it is
        let tree = lengths + 2 + (posState << 3), more = 8, add = 2;
        i = lengths; v = probs[i]; bound = Math.imul(range >>> 11, v);
        if (code >>> 0 < bound >>> 0) { range = bound; probs[i] = v + (2048 - v >> 5); }
        else {
          range = range - bound | 0; code = code - bound | 0; probs[i] = v - (v >> 5);
          if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
          i = lengths + 1; v = probs[i]; bound = Math.imul(range >>> 11, v);
          if (code >>> 0 < bound >>> 0) { range = bound; probs[i] = v + (2048 - v >> 5); tree += 128; add = 10; }
          else { range = range - bound | 0; code = code - bound | 0; probs[i] = v - (v >> 5); tree = lengths + 258; more = 256; add = 18; }
        }
        if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
        let s = 1;
        do {
          i = tree + s; v = probs[i]; bound = Math.imul(range >>> 11, v);
          if (code >>> 0 < bound >>> 0) { range = bound; probs[i] = v + (2048 - v >> 5); s <<= 1; }
          else { range = range - bound | 0; code = code - bound | 0; probs[i] = v - (v >> 5); s = s << 1 | 1; }
          if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
        } while (s < more);
        len = s - more + add;
        if (!fresh) state = state < 7 ? 8 : 11;
        else {                                                                    // and how far
          state = state < 7 ? 7 : 10;
          rep3 = rep2; rep2 = rep1; rep1 = rep0;
          tree = SLOT + (len < 5 ? len - 2 : 3) * 64;
          s = 1;
          do {
            i = tree + s; v = probs[i]; bound = Math.imul(range >>> 11, v);
            if (code >>> 0 < bound >>> 0) { range = bound; probs[i] = v + (2048 - v >> 5); s <<= 1; }
            else { range = range - bound | 0; code = code - bound | 0; probs[i] = v - (v >> 5); s = s << 1 | 1; }
            if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
          } while (s < 64);
          const slot = s - 64;
          if (slot < 4) rep0 = slot;
          else {
            let bits = (slot >> 1) - 1, far = 2 | slot & 1, shift = 0;
            if (slot < 14) { far <<= bits; tree = SPEC + far - slot; }
            else {
              for (bits -= 4; bits > 0; bits--) {
                range >>>= 1;
                code = code - range | 0;
                if (code < 0) { code = code + range | 0; far <<= 1; } else far = far << 1 | 1;
                if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
              }
              far <<= 4; tree = ALIGN; bits = 4;
            }
            for (s = 1; shift < bits; shift++) {
              i = tree + s; v = probs[i]; bound = Math.imul(range >>> 11, v);
              if (code >>> 0 < bound >>> 0) { range = bound; probs[i] = v + (2048 - v >> 5); s <<= 1; }
              else { range = range - bound | 0; code = code - bound | 0; probs[i] = v - (v >> 5); s = s << 1 | 1; far += 1 << shift; }
              if ((range & 0xff000000) === 0) { range <<= 8; code = code << 8 | b[p++]; }
            }
            rep0 = far | 0;
            if (rep0 === -1) throw damaged();                                     // (the mark of the end, before its time)
          }
        }
      }
      if (rep0 < 0 || rep0 >= size || (!full && rep0 >= pos) || len > n) throw damaged();
      n -= len;
      pos = pos + len | 0;
      let from = w - rep0 - 1;
      if (from < 0) from += size;
      if (w + len < size && from + len < size) { for (const end = w + len; w < end;) win[w++] = win[from++]; }
      else {
        for (; len > 0; len--) {
          win[w++] = win[from++];
          if (from === size) from = 0;
          if (w === size) { this.w = w; this.pos = pos; this.flush(); w = 0; full = this.full; }
        }
      }
    }
    Object.assign(this, { p, range, code, state, w, pos, full });
    this.reps = [rep0, rep1, rep2, rep3];
  }
}

function lzma(read, from, to, props, size, sink) {
  if (props.length < 5) throw damaged();
  const d = new Lzma(read, from, to, (props[1] | props[2] << 8 | props[3] << 16 | props[4] << 24) >>> 0, size, sink);
  d.props(props[0]);
  d.reset();
  d.start();
  d.run(size);
  d.flush();
}

// A block of a .chd (js/chdread.js): `size` bytes packed as raw LZMA, without the five bytes of
// its settings, which are given (props: lc + 9 * (lp + 5 * pb)) and without an end mark
export function lzmaBlock(packed, props, size) {
  const out = new Uint8Array(size);
  let o = 0;
  const d = new Lzma((from, to) => packed.subarray(from, to), 0, packed.length, size, size, { write: (b) => { out.set(b, o); o += b.length; } });
  d.props(props);
  d.reset();
  d.start();
  d.run(size);
  d.flush();
  if (o !== size) throw damaged();
  return out;
}

function lzma2(read, from, to, props, size, sink) {
  const v = props[0], d = new Lzma(read, from, to, v >= 40 ? 0xffffffff : (2 | v & 1) * 2 ** ((v >> 1) + 11), size, sink);
  for (let left = size; ;) {
    const control = d.byte();
    if (!control) break;
    if (control < 0x80 && control > 2) throw damaged();
    const n = ((control & 0x80 ? control & 0x1f : 0) << 16 | d.byte() << 8 | d.byte()) + 1;
    if ((left -= n) < 0) throw damaged();
    if (control === 1 || control >= 0xe0) { d.pos = 0; d.full = false; }          // (the dictionary, empty)
    if (control < 0x80) { d.copy(n); continue; }
    const packed = (d.byte() << 8 | d.byte()) + 1;
    if (control >= 0xc0) d.props(d.byte());
    if (control >= 0xa0) d.reset();
    const start = d.at + d.p;
    d.start();
    d.run(n);
    d.seek(start + packed);
  }
  d.flush();
}

// ---------------------------------------------------------------------------- the filters

// (each takes the bytes as they come, keeps those it cannot finish yet, and gives them to the
// next one; end() when there are no more)
const copied = (bytes, before) => { const b = new Uint8Array(before.length + bytes.length); b.set(before); b.set(bytes, before.length); return b; };

class Delta {
  constructor(props, sink) { this.n = props[0] + 1; this.last = new Uint8Array(this.n); this.k = 0; this.sink = sink; }
  write(bytes) {
    const b = bytes.slice(), { n, last } = this;
    let { k } = this;
    for (let i = 0; i < b.length; i++) { last[k] = b[i] = b[i] + last[k]; if (++k === n) k = 0; }
    this.k = k;
    this.sink.write(b);
  }
  end() { this.sink.end(); }
}

// x86 programs: the addresses of their calls and jumps, which were made absolute
const high = (b) => b === 0 || b === 0xff;
class X86 {
  constructor(props, sink) { this.sink = sink; this.rest = new Uint8Array(0); this.at = 0; this.mask = 0; }
  write(bytes) {
    const b = copied(bytes, this.rest), n = b.length;
    let i = 0, last = -1, { mask } = this;
    for (;;) {
      while (i < n - 4 && (b[i] & 0xfe) !== 0xe8) i++;
      if (i >= n - 4) break;
      const gap = i - last;
      last = i;
      if (gap > 3) mask = 0;
      else {
        mask = mask << gap - 1 & 7;
        if (mask && (![1, 1, 1, 0, 1, 0, 0, 0][mask] || high(b[i + 4 - [0, 1, 2, 2, 3, 3, 3, 3][mask]]))) { mask = mask << 1 & 7 | 1; i++; continue; }
      }
      if (!high(b[i + 4])) { mask = mask << 1 & 7 | 1; i++; continue; }
      let from = b[i + 1] | b[i + 2] << 8 | b[i + 3] << 16 | b[i + 4] << 24, to;
      for (;;) {
        to = from - (this.at + i + 5) | 0;
        if (!mask) break;
        const bits = [0, 1, 2, 2, 3, 3, 3, 3][mask] * 8;
        if (!high(to >>> 24 - bits & 255)) break;
        from = to ^ (2 ** (32 - bits) - 1);
      }
      b[i + 1] = to; b[i + 2] = to >> 8; b[i + 3] = to >> 16; b[i + 4] = to >> 24 & 1 ? 0xff : 0;
      i += 5;
    }
    const gap = i - last;
    this.mask = gap > 3 ? 0 : mask << gap - 1 & 7;
    this.at += i;
    this.rest = b.slice(i);
    this.sink.write(b.subarray(0, i));
  }
  end() { this.sink.write(this.rest); this.sink.end(); }
}

// The same, each kind of address apart in a stream of its own; a fourth says which were changed
class Bcj2 {
  constructor(calls, jumps, marks, size, sink) {
    Object.assign(this, { calls, jumps, marks, sink, left: size, c: 0, j: 0, m: 5, before: 0, at: 0 });
    this.probs = new Uint16Array(258).fill(1024);
    this.range = -1;
    this.code = marks[1] << 24 | marks[2] << 16 | marks[3] << 8 | marks[4];
  }
  write(b) {
    const out = new Uint8Array(Math.min(this.left, b.length * 5 + 5));
    let o = 0, { before } = this;
    for (let k = 0; k < b.length && o < out.length;) {
      const x = out[o++] = b[k++], was = before;
      before = x;
      if (o === out.length) break;
      if ((x & 0xfe) !== 0xe8 && !(was === 0x0f && (x & 0xf0) === 0x80)) continue;
      const i = x === 0xe8 ? was : x === 0xe9 ? 256 : 257, v = this.probs[i], bound = Math.imul(this.range >>> 11, v);
      const changed = this.code >>> 0 >= bound >>> 0;
      if (!changed) { this.range = bound; this.probs[i] = v + (2048 - v >> 5); }
      else { this.range = this.range - bound | 0; this.code = this.code - bound | 0; this.probs[i] = v - (v >> 5); }
      if ((this.range & 0xff000000) === 0) { this.range <<= 8; this.code = this.code << 8 | this.marks[this.m++]; }
      if (!changed) continue;
      const from = x === 0xe8 ? this.calls : this.jumps, q = x === 0xe8 ? this.c : this.j;
      if (x === 0xe8) this.c += 4; else this.j += 4;
      if (q + 4 > from.length) throw damaged();
      const to = (from[q] << 24 | from[q + 1] << 16 | from[q + 2] << 8 | from[q + 3]) - (this.at + o + 4) | 0;
      for (let s = 0; s < 32 && o < out.length; s += 8) out[o++] = to >> s;
      before = to >>> 24;
    }
    this.before = before;
    this.at += o;
    this.left -= o;
    this.sink.write(out.subarray(0, o));
  }
  end() { this.sink.end(); }
}

// ---------------------------------------------------------------------------- what is in it

const END = 0, HEADER = 1, ARCHIVE = 2, MORE = 3, MAIN = 4, FILES = 5, PACKED = 6, UNPACKED = 7, PIECES = 8, SIZES = 9, CRCS = 10, FOLDER = 11,
  UNPACKED_SIZES = 12, PIECE_COUNT = 13, EMPTY = 14, EMPTY_FILE = 15, NAMES = 17, ENCODED = 23;

class Reader {
  constructor(b) { this.b = b; this.p = 0; }
  byte() { if (this.p >= this.b.length) throw damaged(); return this.b[this.p++]; }
  bytes(n) { if (this.p + n > this.b.length) throw damaged(); this.p += n; return this.b.subarray(this.p - n, this.p); }
  u32() { const b = this.bytes(4); return (b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24) >>> 0; }
  num() {                                           // (the ones at the top of the first byte: how many bytes follow)
    const first = this.byte();
    let v = 0, mask = 0x80;
    for (let i = 0; i < 8; i++, mask >>= 1) {
      if (!(first & mask)) return v + (first & mask - 1) * 2 ** (8 * i);
      v += this.byte() * 2 ** (8 * i);
    }
    return v;
  }
  count() { const n = this.num(); if (n > 1e6) throw damaged(); return n; }
  flags(n) { const b = this.bytes(n + 7 >> 3); return Array.from({ length: n }, (_, i) => !!(b[i >> 3] & 0x80 >> (i & 7))); }
  crcs(n) { return (this.byte() ? Array(n).fill(true) : this.flags(n)).map((has) => (has ? this.u32() : null)); }
  want(id) { if (this.num() !== id) throw damaged(); }
}
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// How some packed streams become one: the steps ("coders"), and what each takes
function folder(r) {
  const coders = times(r.count(), () => {
    const flags = r.byte(), id = [...r.bytes(flags & 15)].map((x) => x.toString(16).padStart(2, "0")).join("");
    const [ins, outs] = flags & 16 ? [r.count(), r.count()] : [1, 1];
    if (outs !== 1 || ins > 4 || flags & 0xc0) throw cannot(id);
    return { id, ins, props: flags & 32 ? r.bytes(r.count()).slice() : new Uint8Array(0) };
  });
  let n = 0;
  for (const c of coders) { c.first = n; n += c.ins; }
  const from = Array(n).fill(null);                 // (for each thing taken: {coder} or {packed}, where it comes from)
  for (let i = 1; i < coders.length; i++) { const to = r.count(), coder = r.count(); if (to >= n || coder >= coders.length) throw damaged(); from[to] = { coder }; }
  const free = n - coders.length + 1;
  if (free === 1) from[from.indexOf(null)] = { packed: 0 };
  else times(free, (packed) => { const to = r.count(); if (to >= n) throw damaged(); from[to] = { packed }; });
  if (!coders.length || from.includes(null)) throw damaged();
  const used = new Set(from.filter((x) => x.coder !== undefined).map((x) => x.coder));
  return { coders, from, streams: free, last: coders.findIndex((_, i) => !used.has(i)), crc: null };
}

function streams(r) {
  const s = { at: 0, sizes: [], folders: [] };
  let { folders } = s;
  for (let id; (id = r.num()) !== END;) {
    if (id === PACKED) {
      s.at = r.num();
      const n = r.count();
      while ((id = r.num()) !== END) {
        if (id === SIZES) s.sizes = times(n, () => r.num());
        else if (id === CRCS) r.crcs(n);
        else throw damaged();
      }
    } else if (id === UNPACKED) {
      r.want(FOLDER);
      const n = r.count();
      if (r.byte()) throw cannot("external");
      folders = s.folders = times(n, () => folder(r));
      r.want(UNPACKED_SIZES);
      for (const f of folders) { f.unpacked = f.coders.map(() => r.num()); f.size = f.unpacked[f.last]; f.files = [{ size: f.size, crc: null }]; }
      while ((id = r.num()) !== END) {
        if (id !== CRCS) throw damaged();
        r.crcs(n).forEach((crc, i) => { folders[i].crc = folders[i].files[0].crc = crc; });
      }
    } else if (id === PIECES) {
      id = r.num();
      if (id === PIECE_COUNT) { for (const f of folders) f.files = times(r.count(), () => ({ size: f.size, crc: null })); id = r.num(); }
      for (const f of folders) {
        let left = f.size;
        f.files.forEach((x, i) => { if (i < f.files.length - 1) { if (id !== SIZES) throw damaged(); x.size = r.num(); left -= x.size; } else x.size = left; });
        if (left < 0) throw damaged();
      }
      if (id === SIZES) id = r.num();
      if (id === CRCS) {
        const some = folders.flatMap((f) => (f.files.length === 1 && f.crc !== null ? [] : f.files));
        r.crcs(some.length).forEach((crc, i) => { some[i].crc = crc; });
        id = r.num();
      }
      for (const f of folders) if (f.files.length === 1 && f.crc !== null) f.files[0].crc = f.crc;
      if (id !== END) throw damaged();
    } else throw damaged();
  }
  let k = 0, at = 32 + s.at;
  for (const f of folders) {
    f.packed = times(f.streams, () => { if (k >= s.sizes.length) throw damaged(); const from = at; at += s.sizes[k++]; return { from, to: at }; });
  }
  return s;
}

const FILTERS = { "03": Delta, "03030103": X86, "04": X86 };
// What is in a folder, into sink
function decode(read, f, sink, coder = f.last) {
  const c = f.coders[coder], size = f.unpacked[coder], [from, ...more] = f.from.slice(c.first, c.first + c.ins);
  const whole = (x) => {                            // (a short stream, all of it)
    if (x.packed !== undefined) { const { from: a, to: z } = f.packed[x.packed]; return read(a, z); }
    const all = new Uint8Array(f.unpacked[x.coder]);
    let o = 0;
    decode(read, f, { write(b) { all.set(b, o); o += b.length; }, end() {} }, x.coder);
    return all;
  };
  if (c.id === "0303011b" && c.ins === 4 && from.coder !== undefined) { decode(read, f, new Bcj2(whole(more[0]), whole(more[1]), whole(more[2]), size, sink), from.coder); return; }
  if (c.ins !== 1) throw cannot(c.id);
  if (FILTERS[c.id]) {
    const next = new FILTERS[c.id](c.props, sink);
    if (from.coder !== undefined) { decode(read, f, next, from.coder); return; }
    next.write(whole(from));
    next.end();
    return;
  }
  if (from.packed === undefined) throw cannot(c.id);
  const { from: a, to: z } = f.packed[from.packed];
  if (c.id === "030101") lzma(read, a, z, c.props, size, sink);
  else if (c.id === "21") lzma2(read, a, z, c.props, size, sink);
  else if (c.id === "00") { for (let p = a; p < z; p += 1 << 22) sink.write(read(p, Math.min(z, p + (1 << 22)))); }
  else throw cannot(c.id === "06f10701" ? "password" : c.id);
  sink.end();
}

// -> {folders, files: [{path, size, crc}]}, the files in the order of their bytes in the folders
function contents(read, size) {
  const start = new Reader(read(0, Math.min(32, size)));
  if (latin(start.bytes(6)) !== "7z\xbc\xaf\x27\x1c") throw damaged();
  start.bytes(6);
  const [at, atHigh, long, longHigh, crc] = times(5, () => start.u32());
  const from = 32 + at + atHigh * 2 ** 32, to = from + long + longHigh * 2 ** 32;
  if (to > size || long > 1 << 28) throw damaged();
  if (!long) return { folders: [], files: [] };
  let b = read(from, to);
  if (crc32(b) !== crc) throw damaged();
  let r = new Reader(b), id;
  while ((id = r.num()) === ENCODED) {              // (what says what is in it is packed too)
    const [f] = streams(r).folders;
    if (!f || f.size > 1 << 28) throw damaged();
    b = new Uint8Array(f.size);
    let o = 0;
    decode(read, f, { write(x) { b.set(x, o); o += x.length; }, end() {} });
    if (f.crc !== null && crc32(b) !== f.crc) throw damaged();
    r = new Reader(b);
  }
  if (id !== HEADER) throw damaged();
  let folders = [], files = [];
  while ((id = r.num()) !== END) {
    if (id === ARCHIVE) { while ((id = r.num()) !== END) r.bytes(r.num()); }
    else if (id === MORE) streams(r);
    else if (id === MAIN) ({ folders } = streams(r));
    else if (id === FILES) {
      files = times(r.count(), () => ({ path: "", size: 0, crc: 0, empty: false, folder: false }));
      while ((id = r.num()) !== END) {
        const p = new Reader(r.bytes(r.num()));
        if (id === EMPTY) p.flags(files.length).forEach((x, i) => { files[i].empty = files[i].folder = x; });
        else if (id === EMPTY_FILE) { const some = files.filter((x) => x.empty); p.flags(some.length).forEach((x, i) => { some[i].folder = !x; }); }
        else if (id === NAMES) {
          if (p.byte()) throw cannot("external");
          const all = new TextDecoder("utf-16le").decode(p.b.subarray(p.p)).split("\0");
          files.forEach((x, i) => { x.path = (all[i] || "").replace(/\\/g, "/").replace(/^\/+/, ""); });
        }
      }
    } else throw damaged();
  }
  const full = files.filter((x) => !x.empty), inside = folders.flatMap((f) => f.files);
  if (full.length !== inside.length) throw damaged();
  full.forEach((x, i) => Object.assign(inside[i], { path: x.path }));
  return { folders, empty: files.filter((x) => x.empty && !x.folder) };
}

// ---------------------------------------------------------------------------- the .zip

const le = (...fields) => Uint8Array.from(fields.flatMap(([v, n]) => times(n, (i) => Math.floor(v / 256 ** i) % 256)));

export async function toZip(read, size, store, tick = () => {}) {
  const { folders, empty = [] } = contents(read, size), list = [], total = folders.reduce((n, f) => n + f.size, 0) || 1;
  if (total > 0xf0000000 || empty.length + folders.reduce((n, f) => n + f.files.length, 0) > 65535) throw cannot("that big");
  let done = 0;
  // (each file: its header, then its bytes. What a header says of a file is known before its
  // bytes come; where no CRC was kept, only the list at the end has it)
  const begin = (x) => {
    const name = new TextEncoder().encode(x.path);
    Object.assign(x, { name, at: store.size, sum: 0, left: x.size });
    list.push(x);
    store.write(le([0x04034b50, 4], [20, 2], [0x800, 2], [0, 2], [0, 2], [0x21, 2], [x.crc || 0, 4], [x.size, 4], [x.size, 4], [name.length, 2], [0, 2]), name);
  };
  const finish = (x) => { if (x.crc !== null && x.sum !== x.crc) throw damaged(); };
  for (const x of empty) begin(x);
  for (const f of folders) {
    let i = -1, x = null;
    // (the file the next byte is of, if there is one)
    const next = () => {
      while (!x || !x.left) {
        if (x) finish(x);
        x = f.files[++i];
        if (!x) return false;
        begin(x);
      }
      return true;
    };
    decode(read, f, {
      write(b) {
        for (let o = 0; o < b.length;) {
          if (!next()) throw damaged();
          const part = b.subarray(o, o + Math.min(x.left, b.length - o));
          x.sum = crc32(part, x.sum);
          store.write(part);
          x.left -= part.length;
          o += part.length;
        }
        done += b.length;
        tick(done / total);
      },
      end() { if (next()) throw damaged(); },
    });
  }
  const at = store.size;
  for (const x of list) {
    store.write(le([0x02014b50, 4], [20, 2], [20, 2], [0x800, 2], [0, 2], [0, 2], [0x21, 2], [x.sum, 4], [x.size, 4], [x.size, 4], [x.name.length, 2],
      [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [x.at, 4]), x.name);
  }
  store.write(le([0x06054b50, 4], [0, 2], [0, 2], [list.length, 2], [list.length, 2], [store.size - at, 4], [at, 4], [0, 2]));
  return store.end();
}
