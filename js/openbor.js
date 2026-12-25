/* An OpenBOR game among the chosen files: its .pak, loose or in a .zip. Only its table of names
 * and two small texts are read here, never the whole file, which can be hundreds of MB: what
 * the console cannot run is told at once, and the pack itself goes to the worker as a Blob.
 *
 *   findPack(files) -> null, {error, args} or
 *                      {blob, name, id, others: [names of the files that are not it]}
 *     id: SHA-1 of the table of names, which tells one version of a game from another
 *         (games/openbor/game.json's `known`), or null where the browser cannot make it
 */
import { zipFiles } from "./disc.js";

const latin = (b) => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
const u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
const bytesOf = async (blob, from, to) => new Uint8Array(await blob.slice(from, to).arrayBuffer());
const nameOf = (path) => path.split(/[\\/]/).pop();
const MODES = ["320x240", "480x272", "640x480", "720x480", "800x480", "800x600", "960x540"];    // (as in prepare.py)

// The table at the pack's end: {bytes, files: name -> [offset, size]}, or null. Quake's .pak starts
// with PACK too: an OpenBOR game has its levels or its models.
async function tableOf(blob) {
  if (blob.size < 16 || latin(await bytesOf(blob, 0, 4)) !== "PACK") return null;
  const at = u32(await bytesOf(blob, blob.size - 4, blob.size), 0);
  if (at < 8 || at > blob.size - 16 || blob.size - at > 16 << 20) return null;
  const b = await bytesOf(blob, at, blob.size - 4), files = new Map();
  for (let p = 0; p + 12 <= b.length;) {
    const n = u32(b, p);
    if (n < 13 || p + n > b.length) break;
    files.set(latin(b.subarray(p + 12, p + n)).split("\0")[0].toLowerCase().replace(/\\/g, "/"), [u32(b, p + 4), u32(b, p + 8)]);
    p += n;
  }
  return files.has("data/levels.txt") || files.has("data/models.txt") ? { bytes: b, files } : null;
}

// Why the console cannot run it, by its data/video.txt (prepare.py's unfit())
async function unfit(blob, files) {
  const at = files.get("data/video.txt");
  if (!at) return null;                              // (the engine's own: 320x240, 8 bits)
  for (const line of latin(await bytesOf(blob, at[0], at[0] + at[1])).split(/\r\n|\r|\n/)) {
    const w = line.split("#")[0].trim().split(/\s+/);
    if (w[0].toLowerCase() === "colourdepth" && (w[1] || "").toLowerCase() !== "8bit") return { error: "borColour", args: [w[1] || "32bit"] };
    if (w.length > 1 && w[0].toLowerCase() === "video" && w[1] !== "0") return { error: "borScreen", args: [MODES[w[1]] || w[1]] };
  }
  return null;
}

export async function findPack(files) {
  let encrypted = false;
  for (const f of files) {
    if (f.gwxDeep) continue;
    const inside = /\.zip$/i.test(f.name) ? await zipFiles(f).catch(() => [])
      : [{ name: f.name, size: f.size, head: (n) => bytesOf(f, 0, n), blob: async () => f }];
    const paks = [];
    for (const it of inside) {
      if (/\.spk$/i.test(it.name)) encrypted = true;
      if (/\.pak$/i.test(it.name) && latin(await it.head(4).catch(() => new Uint8Array(0))) === "PACK") paks.push(it);
    }
    paks.sort((a, b) => b.size - a.size);            // (of several in a .zip, the biggest)
    for (const it of paks) {
      const blob = await it.blob(), table = await tableOf(blob);
      if (!table) continue;
      const bad = await unfit(blob, table.files);
      if (bad) return bad;
      const h = window.crypto && crypto.subtle && await crypto.subtle.digest("SHA-1", table.bytes);
      return { blob, name: nameOf(it.name), id: h ? [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join("") : null,
               others: files.filter((x) => x !== f).map((x) => x.name) };
    }
  }
  return encrypted ? { error: "borSpk", args: [] } : null;
}
