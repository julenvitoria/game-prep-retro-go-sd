/* ROM patches, applied in the browser: IPS, BPS and UPS, and the .zip they are usually
 * downloaded in. Used for translations: the patch plus the user's own base ROM make the
 * translated ROM the extractor wants, told by its SHA-1 like any other.
 *
 *   applyPatch(name, patch, base) -> Uint8Array (throws on a bad patch)
 *   unzip(bytes, keep?) -> [{name, data}]    (stored and deflated entries; keep(name): only those)
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b) {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const u32le = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
const magic = (b, s) => [...s].every((ch, i) => b[i] === ch.charCodeAt(0));

function applyIPS(p, src) {
  let out = new Uint8Array(src);
  const grow = (n) => { if (n > out.length) { const o = new Uint8Array(n); o.set(out); out = o; } };
  let i = 5;
  for (;;) {
    if (i + 3 > p.length) throw new Error("IPS: cut short");
    if (p[i] === 0x45 && p[i + 1] === 0x4f && p[i + 2] === 0x46) {          // "EOF"
      i += 3;
      if (i + 3 <= p.length) out = out.slice(0, p[i] << 16 | p[i + 1] << 8 | p[i + 2]);  // (truncate)
      return out;
    }
    const off = p[i] << 16 | p[i + 1] << 8 | p[i + 2];
    let size = p[i + 3] << 8 | p[i + 4];
    i += 5;
    if (size) {
      grow(off + size);
      out.set(p.subarray(i, i + size), off);
      i += size;
    } else {                                                                 // RLE
      size = p[i] << 8 | p[i + 1];
      grow(off + size);
      out.fill(p[i + 2], off, off + size);
      i += 3;
    }
  }
}

function varint(p, pos) {
  let data = 0, shift = 1;
  for (;;) {
    const x = p[pos.i++];
    data += (x & 0x7f) * shift;
    if (x & 0x80) return data;
    shift *= 128;
    data += shift;
  }
}

function checkFooter(kind, p, src, out) {
  const n = p.length;
  if (crc32(p.subarray(0, n - 4)) !== u32le(p, n - 4)) throw new Error(`${kind}: the patch file is damaged`);
  if (crc32(src) !== u32le(p, n - 12)) throw new Error(`${kind}: wrong base ROM for this patch`);
  if (crc32(out) !== u32le(p, n - 8)) throw new Error(`${kind}: the result does not check out`);
}

function applyBPS(p, src) {
  const pos = { i: 4 };
  const srcSize = varint(p, pos), outSize = varint(p, pos), meta = varint(p, pos);
  pos.i += meta;
  if (srcSize !== src.length) throw new Error("BPS: wrong base ROM for this patch (size)");
  const out = new Uint8Array(outSize);
  let o = 0, srcRel = 0, outRel = 0;
  const end = p.length - 12;
  while (pos.i < end) {
    const d = varint(p, pos), len = Math.floor(d / 4) + 1, act = d & 3;
    if (act === 0) { out.set(src.subarray(o, o + len), o); o += len; }
    else if (act === 1) { out.set(p.subarray(pos.i, pos.i + len), o); pos.i += len; o += len; }
    else {
      const v = varint(p, pos), delta = (v & 1 ? -1 : 1) * Math.floor(v / 2);
      if (act === 2) { srcRel += delta; for (let k = 0; k < len; k++) out[o++] = src[srcRel++]; }
      else { outRel += delta; for (let k = 0; k < len; k++) out[o++] = out[outRel++]; }
    }
  }
  checkFooter("BPS", p, src, out);
  return out;
}

function applyUPS(p, src) {
  const pos = { i: 4 };
  const inSize = varint(p, pos), outSize = varint(p, pos);
  if (inSize !== src.length) throw new Error("UPS: wrong base ROM for this patch (size)");
  const out = new Uint8Array(outSize);
  out.set(src.subarray(0, Math.min(src.length, outSize)));
  let o = 0;
  const end = p.length - 12;
  while (pos.i < end) {
    o += varint(p, pos);
    for (;;) {
      const x = p[pos.i++];
      if (!x) { o++; break; }
      if (o < outSize) out[o] = (o < src.length ? src[o] : 0) ^ x;
      o++;
    }
  }
  checkFooter("UPS", p, src, out);
  return out;
}

export function applyPatch(name, patch, base) {
  const p = new Uint8Array(patch), b = new Uint8Array(base);
  if (magic(p, "PATCH")) return applyIPS(p, b);
  if (magic(p, "BPS1")) return applyBPS(p, b);
  if (magic(p, "UPS1")) return applyUPS(p, b);
  throw new Error(`${name}: not an IPS, BPS or UPS patch`);
}

export const isPatchName = (n) => /\.(ips|bps|ups)$/i.test(n);
export const isZipName = (n) => /\.zip$/i.test(n);

async function inflateRaw(data) {
  const s = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

/* The entries of a .zip, from its central directory (enough for patch downloads). */
export async function unzip(buf, keep = () => true) {
  const b = new Uint8Array(buf);
  let e = b.length - 22;
  while (e >= 0 && u32le(b, e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("not a zip file");
  const count = b[e + 10] | b[e + 11] << 8;
  let c = u32le(b, e + 16);
  // (a zip after something else, as a self-extracting .exe: offsets from the zip's own start)
  const cdSize = u32le(b, e + 12);
  let shift = 0;
  if (u32le(b, c) !== 0x02014b50 && e >= cdSize && u32le(b, e - cdSize) === 0x02014b50) {
    shift = e - cdSize - c;
    c = e - cdSize;
  }
  const out = [];
  for (let k = 0; k < count; k++) {
    if (u32le(b, c) !== 0x02014b50) throw new Error("zip: damaged directory");
    const method = b[c + 10] | b[c + 11] << 8;
    let csize = u32le(b, c + 20), usize = u32le(b, c + 24);
    const nlen = b[c + 28] | b[c + 29] << 8, xlen = b[c + 30] | b[c + 31] << 8, clen = b[c + 32] | b[c + 33] << 8;
    let local = u32le(b, c + 42);
    // ZIP64: a field at 0xFFFFFFFF is in the extra block 0x0001, in the order
    // uncompressed size, compressed size, local header offset (only those that overflowed)
    if (csize === 0xffffffff || usize === 0xffffffff || local === 0xffffffff) {
      for (let x = c + 46 + nlen; x + 4 <= c + 46 + nlen + xlen;) {
        const id = b[x] | b[x + 1] << 8, len = b[x + 2] | b[x + 3] << 8;
        if (id === 1) {
          let q = x + 4;
          const u64 = () => { const v = u32le(b, q) + u32le(b, q + 4) * 2 ** 32; q += 8; return v; };
          if (usize === 0xffffffff) usize = u64();
          if (csize === 0xffffffff) csize = u64();
          if (local === 0xffffffff) local = u64();
          break;
        }
        x += 4 + len;
      }
    }
    local += shift;
    const name = new TextDecoder().decode(b.subarray(c + 46, c + 46 + nlen));
    c += 46 + nlen + xlen + clen;
    if (name.endsWith("/") || !keep(name)) continue;
    const lnlen = b[local + 26] | b[local + 27] << 8, lxlen = b[local + 28] | b[local + 29] << 8;
    const raw = b.subarray(local + 30 + lnlen + lxlen, local + 30 + lnlen + lxlen + csize);
    if (method === 0) out.push({ name, data: raw.slice() });
    else if (method === 8) out.push({ name, data: await inflateRaw(raw) });
    // (other methods: skipped)
  }
  return out;
}
