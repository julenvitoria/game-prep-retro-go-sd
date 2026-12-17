/* The worker js/archive.js gives each .7z to: here its bytes can be read at once, where they
 * are needed, and what comes out goes straight to the disk. */
import { toZip } from "./7z.js";
import { openStore } from "./scratch.js";

onmessage = async ({ data: { file, place } }) => {
  try {
    const reader = new FileReaderSync(), read = (from, to) => new Uint8Array(reader.readAsArrayBuffer(file.slice(from, to)));
    let told = 0;
    const zip = await toZip(read, file.size, await openStore(place), (done) => { if (done - told >= 0.01) postMessage({ done: (told = done) }); });
    postMessage({ zip });
  } catch (e) {
    postMessage({ error: String((e && e.message) || e) });
  }
};
