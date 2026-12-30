/* A Mega-CD disc as its owner has it, a .cue with its .bin, .iso, .wav or .mp3 files (or a .zip
 * of them), or a .chd with blocks too big for the console (chdman's usual ones), made into the
 * .chd the Mega-CD core takes (js/chd.js has the format; js/chdread.js reads the other).
 *
 *   findDisc(files)                   null if there is no disc among the chosen files;
 *                                     {error, args, maybe}: a text's key, why not (maybe: it may
 *                                     be another game, with a .cue among its files); or
 *                                     {stem, title, tracks, disc, files, others}: the disc
 *   makeChd(found, progress, signal)  -> the .chd, a Blob. progress(0..1); an AbortSignal stops it
 *
 * The files are never read whole: a disc is 300 to 700 MB. The work is shared out among
 * workers (js/chd-worker.js), and one more puts together what they make, in order.
 */
import { SECTOR, jobs, discHunks } from "./chd.js";
import { mp3Index, Mp3 } from "./mp3.js";
import { kept } from "./scratch.js";
import { openChd, ChdDisc } from "./chdread.js";

const latin = (b) => String.fromCharCode(...b);
const u16 = (b, o) => b[o] | b[o + 1] << 8;
const u32 = (b, o) => (u16(b, o) | u16(b, o + 2) << 16) >>> 0;
const bytesOf = async (blob, from, to) => new Uint8Array(await blob.slice(from, to).arrayBuffer());
const nameOf = (path) => path.split(/[\\/]/).pop();

// ---------------------------------------------------------------------------- the files

// One of the chosen files, or one inside a .zip: {name, size, head(n), blob()}. Only blob()
// takes it out of the .zip.
const plainFile = (f) => ({ name: f.name, size: f.size, head: (n) => bytesOf(f, 0, n), blob: async () => f });

async function firstBytes(stream, n) {
  const b = new Uint8Array(n), reader = stream.getReader();
  let have = 0;
  while (have < n) {
    const { value, done } = await reader.read();
    if (done) break;
    b.set(value.subarray(0, n - have), have);
    have += Math.min(value.length, n - have);
  }
  reader.cancel().catch(() => {});
  return b.subarray(0, have);
}

// A name in a .zip: UTF-8, or whatever an old one was made with
function zipName(b) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return new TextDecoder("windows-1252").decode(b); }
}

// (all: with its folders, each one's whole path, and what cannot be taken out, marked bad)
export async function zipFiles(zip, all = false) {
  const tail = await bytesOf(zip, Math.max(0, zip.size - 65557), zip.size);
  let e = tail.length - 22;
  while (e >= 0 && u32(tail, e) !== 0x06054b50) e--;
  if (e < 0) return [];
  const at = u32(tail, e + 16), dir = await bytesOf(zip, at, at + u32(tail, e + 12)), list = [];
  for (let c = 0; c + 46 <= dir.length && u32(dir, c) === 0x02014b50; c += 46 + u16(dir, c + 28) + u16(dir, c + 30) + u16(dir, c + 32)) {
    const method = u16(dir, c + 10), extra = c + 46 + u16(dir, c + 28);
    const path = zipName(dir.subarray(c + 46, extra)), name = nameOf(path), flags = u16(dir, c + 8);
    let size = u32(dir, c + 24), packed = u32(dir, c + 20), local = u32(dir, c + 42);
    // (ZIP64: those at 0xFFFFFFFF are in the extra block 0x0001, in this order)
    for (let x = extra, end = extra + u16(dir, c + 30); x + 4 <= end; x += 4 + u16(dir, x + 2)) {
      if (u16(dir, x) !== 1) continue;
      let o = x + 4;
      [size, packed, local] = [size, packed, local].map((v) => (v === 0xffffffff ? u32(dir, (o += 8) - 8) + u32(dir, o - 4) * 2 ** 32 : v));
    }
    const bad = method !== 0 && method !== 8 || flags & 1;
    if (all && !name) { list.push({ path, dir: true }); continue; }
    if (!name || (bad && !(all && list.push({ path, name, size, bad: true })))) continue;
    if (bad) continue;
    const data = async () => {
      const h = await bytesOf(zip, local, local + 30), start = local + 30 + u16(h, 26) + u16(h, 28);
      return zip.slice(start, start + packed);
    };
    const stream = async () => (method ? (await data()).stream().pipeThrough(new DecompressionStream("deflate-raw")) : (await data()).stream());
    const blob = async () => {
      const b = method ? await new Response(await stream()).blob() : await data();
      if (b.size !== size) throw new Error(`${name}: damaged .zip`);
      return b;
    };
    list.push({ name, path, size, crc: u32(dir, c + 16), time: u32(dir, c + 12), head: async (n) => firstBytes(await stream(), n), blob });
  }
  return list;
}

// ---------------------------------------------------------------------------- the .cue

const TYPES = { "AUDIO": ["AUDIO", 2352], "MODE1/2352": ["MODE1_RAW", 2352], "MODE1/2048": ["MODE1", 2048], "MODE2/2352": ["MODE2_RAW", 2352] };

function cueText(bytes) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

// -> {files: [{name, type}], tracks: [{number, mode, file, index0, index1, pregap, postgap}]}
export function parseCue(text) {
  const files = [], tracks = [];
  const frames = (m, i) => (Number(m[i]) * 60 + Number(m[i + 1])) * 75 + Number(m[i + 2]);
  for (const line of text.split(/\r\n|\r|\n/)) {
    const t = tracks[tracks.length - 1];
    let m;
    if ((m = /^\s*FILE\s+(?:"([^"]+)"|(\S+))\s+(\S+)/i.exec(line))) {
      const name = m[1] || m[2];                    // (the same one again, for each track: still one file)
      if (!files.length || files[files.length - 1].name !== name) files.push({ name, type: m[3].toUpperCase() });
    } else if ((m = /^\s*TRACK\s+(\d+)\s+(\S+)/i.exec(line))) {
      tracks.push({ number: tracks.length + 1, mode: m[2].toUpperCase(), file: files.length - 1, index0: null, index1: null, pregap: 0, postgap: 0 });
    } else if (!t) continue;
    else if ((m = /^\s*INDEX\s+0*([01])\s+(\d+):(\d+):(\d+)/i.exec(line))) {
      // (its pause at the end of the file before: it stays there, as the end of that track)
      if (t.file !== files.length - 1) { t.file = files.length - 1; t.index0 = null; }
      t[`index${m[1]}`] = frames(m, 2);
    } else if ((m = /^\s*(PREGAP|POSTGAP)\s+(\d+):(\d+):(\d+)/i.exec(line))) t[m[1].toLowerCase()] = frames(m, 2);
  }
  return { files, tracks: tracks.filter((t) => t.file >= 0 && t.index1 !== null) };
}

// The samples of a .wav: {start, size}, or null if it is not 16-bit stereo at 44.1 kHz.
function wavData(b, size) {
  if (latin(b.subarray(0, 4)) !== "RIFF" || latin(b.subarray(8, 12)) !== "WAVE") return null;
  let right = false;
  for (let o = 12; o + 8 <= b.length;) {
    const id = latin(b.subarray(o, o + 4)), n = u32(b, o + 4);
    if (id === "fmt ") right = u16(b, o + 10) === 2 && u32(b, o + 12) === 44100 && u16(b, o + 22) === 16;
    if (id === "data") return right ? { start: o + 8, size: Math.min(n, size - o - 8) } : null;
    o += 8 + n + (n & 1);
  }
  return null;
}

// The .cue's tracks over its files: the disc js/chd.js wants. (The pauses, as the core's own
// reading of a .cue has them: the sectors from INDEX 00 to INDEX 01 are the track's, and a
// PREGAP is silence that is in no file.)
async function layOut(cue, items) {
  const tracks = [], runs = [], starts = [];
  for (const it of items) {
    const raw = /^(BINARY|MOTOROLA)$/.test(it.type), wav = !raw && wavData(await it.head(1 << 16), it.size);
    if (raw || wav) { starts.push(wav || { start: 0, size: it.size }); continue; }
    // (anything else is an .mp3, which is read from here on as the samples it has)
    const blob = await it.blob(), index = await mp3Index(blob);
    if (!index) return { error: "mcdMusic", args: [it.name] };
    const mp3 = new Mp3(blob, index);
    it.blob = async () => mp3;
    starts.push({ start: 0, size: mp3.size });
  }
  let at = 0;                                       // (in the file, where the track begins)
  for (let i = 0; i < cue.tracks.length; i++) {
    const t = cue.tracks[i], next = cue.tracks[i + 1], known = TYPES[t.mode];
    if (!known) return { error: "mcdMode", args: [t.number, t.mode] };
    const [type, size] = known, audio = type === "AUDIO", first = !i || cue.tracks[i - 1].file !== t.file;
    const from = t.index0 !== null && t.index0 <= t.index1 ? t.index0 : first ? 0 : t.index1;
    if (first) at = 0;
    const { start, size: bytes } = starts[t.file];
    const frames = next && next.file === t.file ? (next.index0 !== null ? next.index0 : next.index1) - from : Math.floor((bytes - at) / size);
    if (!(frames > 0) || at + frames * size > bytes) return { error: "mcdShort", args: [items[t.file].name] };
    const pause = t.index1 - from;
    if (pause && t.pregap && i) tracks[i - 1].postgap += t.pregap;
    tracks.push({ number: t.number, type, frames, pregap: pause || t.pregap, pregapInFile: !!pause, postgap: t.postgap });
    runs.push({ file: t.file, offset: start + at, frames, size, audio, big: items[t.file].type === "MOTOROLA" });
    at += frames * size;
  }
  return { tracks, runs };
}

// ---------------------------------------------------------------------------- what was chosen

const SYNC = "\0\xff\xff\xff\xff\xff\xff\xff\xff\xff\xff\0";
const isDiscImage = (b) => /^SEGA(DISC|BOOT|DATA)/.test(latin(b.subarray(0, 12))) || (latin(b.subarray(0, 12)) === SYNC && /^SEGA(DISC|BOOT|DATA)/.test(latin(b.subarray(16, 28))));

// A .chd already: will the core open it? (version 5, blocks of 2 sectors at most, no Zstandard)
const coreOpens = (b) => { const v = new DataView(b.buffer, b.byteOffset); return v.getUint32(12) === 5 && v.getUint32(56) <= 2 * 2448 && !latin(b.subarray(16, 32)).includes("cdzs"); };

// A Mega-CD's data track without its .cue, or a .chd: told by their first bytes
async function imageIn(items) {
  for (const it of items.filter((x) => x.size > 1 << 20 || /\.chd$/i.test(x.name))) {
    const b = await it.head(64);
    if (isDiscImage(b)) return { error: "mcdNeeds", args: [] };
    if (latin(b.subarray(0, 8)) === "MComprHD") return coreOpens(b) ? { error: "mcdChdGood", args: [it.name] } : readChd(it);
  }
  return null;
}

// A .chd, as the disc it holds: its tracks as they are, all in one "file" of 2352-byte sectors
export async function readChd(it) {
  const image = await it.blob(), info = await openChd(image).catch((e) => ({ error: e.message }));
  if (info.error) return { error: "mcdChdCannot", args: [it.name, info.error] };
  const known = Object.values(TYPES).map(([type]) => type), odd = info.tracks.find((t) => !known.includes(t.type));
  if (odd) return { error: "mcdMode", args: [odd.number, odd.type] };
  const disc = new ChdDisc(image, info), tracks = info.tracks;
  const runs = tracks.map((t, i) => ({ file: 0, offset: info.starts[i] * SECTOR, frames: t.frames, size: SECTOR, audio: t.type === "AUDIO", big: true }));
  // the first sector says what disc it is, and its name (as for a .cue)
  const skip = runs[0].offset + (/_RAW$/.test(tracks[0].type) ? 16 : 0);
  let sector = new Uint8Array(0);
  if (!runs[0].audio) {
    try { sector = new Uint8Array(await disc.slice(skip, skip + 0x200).arrayBuffer()); } catch (e) { return { error: "mcdChdCannot", args: [it.name, e.message] }; }
  }
  if (!/^SEGA(DISC|BOOT|DATA)/.test(latin(sector.subarray(0, 12)))) return { error: "mcdNot", args: [it.name] };
  const text = (o) => latin(sector.subarray(o, o + 48)).replace(/[^ -~]+/g, " ").replace(/ +/g, " ").trim();
  return { stem: it.name.replace(/\.chd$/i, ""), title: text(0x150) || text(0x120), tracks: tracks.length, source: it.name,
           disc: { tracks: tracks.map((t) => ({ ...t })), runs }, files: [{ name: it.name, size: disc.size, blob: async () => disc }], others: [] };
}

// What goes with a disc, of any console. Anything else beside a .cue that is not a Mega-CD's, and
// what was chosen may be a DOS game (they came on CDs: its .zip can have the .cue of its music).
const OF_A_DISC = /\.(cue|bin|iso|img|wav|mp3|ogg|flac|ape|sub|ccd|mds|mdf|m3u|txt|nfo|md5|sfv|jpe?g|png|pdf)$/i;

export async function findDisc(files) {
  let items = [];
  for (const f of files) {
    const inside = /\.zip$/i.test(f.name) ? await zipFiles(f).catch(() => []) : [];
    if (inside.some((x) => /\.cue$/i.test(x.name))) items.push(...inside); else items.push(plainFile(f));
  }
  items = items.filter((x) => !x.name.startsWith("."));      // (hidden: a Mac puts a "._x.cue" beside x.cue)
  const cues = items.filter((x) => /\.cue$/i.test(x.name));
  if (!cues.length) return imageIn(items);
  const found = cues.length > 1 ? { error: "mcdOne", args: [] } : await readDisc(cues[0], items.filter((x) => x !== cues[0]));
  if (found.error) found.maybe = items.some((x) => !OF_A_DISC.test(x.name)) && !await imageIn(items);
  return found;
}

async function readDisc(cueFile, items) {
  const cue = parseCue(cueText(await cueFile.head(1 << 16)));
  if (!cue.tracks.length) return { error: "mcdCue", args: [cueFile.name] };
  const used = cue.files.map(({ name, type }) => {
    const n = nameOf(name), same = (x) => x.normalize("NFC").toLowerCase(), stem = (x) => same(x).replace(/\.(wav|mp3)$/, "");
    const it = items.find((x) => x.name === n) || items.find((x) => same(x.name) === same(n))
      // (its music turned from one kind to the other since the .cue was made; or one file, renamed)
      || (type.match(/^(WAVE|MP3)$/) && items.find((x) => stem(x.name) !== same(x.name) && stem(x.name) === stem(n)))
      || (cue.files.length === 1 && items.length === 1 ? items[0] : null);
    return it ? { ...it, type } : { missing: n };
  });
  const missing = used.filter((x) => x.missing).map((x) => x.missing);
  if (missing.length) return { error: "mcdMissing", args: [missing.slice(0, 5).join(", ") + (missing.length > 5 ? "…" : "")] };
  const disc = await layOut(cue, used);
  if (disc.error) return disc;
  // the first sector says what disc it is, and its name (the one for overseas, or Japan's)
  const run = disc.runs[0], skip = run.offset + (run.size === SECTOR ? 16 : 0);
  const sector = run.audio ? new Uint8Array(0) : (await used[run.file].head(skip + 0x200)).subarray(skip);
  if (!/^SEGA(DISC|BOOT|DATA)/.test(latin(sector.subarray(0, 12)))) return { error: "mcdNot", args: [cueFile.name] };
  const text = (o) => latin(sector.subarray(o, o + 48)).replace(/[^ -~]+/g, " ").replace(/ +/g, " ").trim();
  return { stem: cueFile.name.replace(/\.cue$/i, ""), title: text(0x150) || text(0x120), tracks: disc.tracks.length,
           disc, files: used, others: items.filter((x) => !used.some((u) => u.name === x.name)).map((x) => x.name) };
}

// ---------------------------------------------------------------------------- the work

export async function makeChd({ disc, files }, progress = () => {}, signal = null) {
  const blobs = [];
  for (const f of files) blobs.push(await f.blob());
  return kept((place) => compress(disc, blobs, place, progress, signal));
}

async function compress(disc, files, place, progress, signal) {
  const list = [...jobs(disc)], total = discHunks(disc), workers = [];
  const count = Math.max(1, Math.min(8, navigator.hardwareConcurrency || 2, list.length));
  let given = 0, next = 0, added = 0, hunks = 0;    // (jobs: given out, passed on in order, in the file)
  const ready = new Map(), idle = [];
  try {
    return await new Promise((ok, fail) => {
      if (signal) {
        signal.throwIfAborted();
        signal.addEventListener("abort", () => fail(signal.reason), { once: true });
      }
      const start = (first, got) => {
        const w = new Worker(new URL("./chd-worker.js", import.meta.url), { type: "module" });
        workers.push(w);
        w.onerror = (e) => fail(new Error(e.message || "chd-worker.js"));
        w.onmessage = ({ data: m }) => { if (m.error) fail(new Error(m.error)); else got(m, w); };
        w.postMessage(first);
        return w;
      };
      // (not too far ahead of the one that is missing: what is ready waits in memory)
      const give = () => {
        while (idle.length && given < list.length && given - added < 4 * count) {
          idle.pop().postMessage({ n: given, job: list[given] });
          given++;
        }
      };
      const writer = start({ disc, place }, (m) => {
        if (m.chd) { ok(new Blob([m.chd], { type: m.chd.type })); return; }
        hunks += m.added;
        progress(hunks / total);
        if (++added === list.length) writer.postMessage({ end: true }); else give();
      });
      for (let i = 0; i < count; i++) {
        idle.push(start({ files }, (m, w) => {
          ready.set(m.n, m.result);
          for (let r; (r = ready.get(next)); next++) {
            writer.postMessage({ add: r }, [r.data.buffer, r.raw.buffer]);
            ready.delete(next);
          }
          idle.push(w);
          give();
        }));
      }
      give();
    });
  } finally {
    for (const w of workers) w.terminate();
  }
}
