/* The .7z files among the chosen ones, each turned into a .zip (js/7z.js), which is what the
 * rest of the page reads: so any game may come in one. The parts of one that was split
 * (x.7z.001, x.7z.002...) count as one.
 *
 *   unpacked(files, progress, signal)  -> {files, bad}: the files, with a .zip in the place of
 *                                         each .7z (its own name in .gwxFrom), and the names of
 *                                         those that do not open (a password, damaged...; a
 *                                         .rar never does)
 */
import { kept } from "./scratch.js";

const START = { "377abcaf271c": "7z", "526172211a07": "rar" };
const kindOf = async (f) => START[[...new Uint8Array(await f.slice(0, 6).arrayBuffer())].map((x) => x.toString(16).padStart(2, "0")).join("")];

function toZip(file, progress, signal) {
  return kept((place) => new Promise((ok, fail) => {
    signal.throwIfAborted();
    const w = new Worker(new URL("./7z-worker.js", import.meta.url), { type: "module" });
    const end = (f, x) => { w.terminate(); f(x); };
    signal.addEventListener("abort", () => end(fail, signal.reason), { once: true });
    w.onerror = (e) => end(fail, new Error(e.message || "7z-worker.js"));
    w.onmessage = ({ data: m }) => {
      if (m.error) end(fail, new Error(m.error));
      else if (m.zip) end(ok, m.zip);
      else progress(m.done);
    };
    w.postMessage({ file, place });
  }));
}

export async function unpacked(chosen, progress, signal) {
  // (one in a subfolder of a dropped folder is a file of the game there: left as it is)
  const kinds = await Promise.all(chosen.map((f) => (f.gwxDeep ? null : kindOf(f).catch(() => null)))), files = [], bad = [], todo = [];
  const part = (f) => /^(.*\.7z)\.(\d+)$/i.exec(f.name), used = new Set();
  chosen.forEach((f, i) => {
    if (kinds[i] === "rar") bad.push(f.name);
    if (kinds[i] !== "7z") return;
    used.add(f);
    const m = part(f), rest = m ? chosen.filter((x) => { const y = part(x); return y && x !== f && y[1] === m[1]; }) : [];
    rest.sort((a, b) => part(a)[2] - part(b)[2]).forEach((x) => used.add(x));
    todo.push({ f, whole: rest.length ? new Blob([f, ...rest]) : f, name: `${(m ? m[1] : f.name).replace(/\.(7z|zip)$/i, "")}.zip` });
  });
  // (a part without the first one)
  for (const f of chosen) if (part(f) && !used.has(f) && !f.gwxDeep) bad.push(f.name);
  const total = todo.reduce((n, x) => n + x.whole.size, 0);
  let before = 0;
  if (todo.length) progress(0);
  const made = new Map();
  for (const { f, whole, name } of todo) {
    try {
      const zip = await toZip(whole, (done) => progress((before + done * whole.size) / total), signal);
      made.set(f, Object.assign(new File([zip], name), { gwxFrom: f.name }));
    } catch (e) {
      if (signal.aborted) throw e;
      console.warn(`${f.name}: ${e.message}`);
      bad.push(f.name);
    }
    before += whole.size;
  }
  for (const f of chosen) if (made.has(f)) files.push(made.get(f)); else if (!used.has(f) && !bad.includes(f.name)) files.push(f);
  return { files, bad };
}
