/* One of the workers js/disc.js shares a .chd out among: it compresses the hunks of each job it
 * is given, or puts the compressed ones together in the file. */
import { ChdFile, encodeJob } from "./chd.js";
import { Mp3 } from "./mp3.js";
import { ChdDisc } from "./chdread.js";
import { openStore } from "./scratch.js";

let files = null, chd = null;

async function doing(m) {
  // (the disc's files, once. An .mp3 comes as what js/mp3.js knows of it, a .chd as js/chdread.js's)
  if (m.files) files = m.files.map((f) => (f instanceof Blob ? f : f.info ? new ChdDisc(f.blob, f.info) : new Mp3(f.blob, f.index)));
  if (m.job) {
    const result = await encodeJob(files, m.job);
    postMessage({ n: m.n, result }, [result.data.buffer, result.raw.buffer]);
  }
  if (m.disc) chd = new ChdFile(m.disc, await openStore(m.place));
  if (m.add) {
    chd.add(m.add);
    postMessage({ added: m.add.sizes.length });
  }
  if (m.end) postMessage({ chd: await chd.finish() });
}

// (one message after another, though some have to wait)
let last = Promise.resolve();
onmessage = ({ data }) => {
  last = last.then(() => doing(data)).catch((e) => postMessage({ error: String((e && e.message) || e) }));
};
