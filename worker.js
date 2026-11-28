/* Runs a game's extractor in Pyodide (Python in the browser), off the page's thread.
 *
 * In:  {type: "run", gid, rom: ArrayBuffer, langs: [{code, rom: ArrayBuffer}]}
 * Out: {type: "status", key}            loading python / packages / files, extracting
 *      {type: "log", text}              what the tool prints
 *      {type: "done", name, data}       the .dat (ArrayBuffer)
 *      {type: "error", key?, message, detail}   (key: a message the page has, e.g. noPython)
 *
 * Nothing is sent anywhere: the ROM and the result stay in this tab. Pyodide itself comes
 * from the jsDelivr CDN, pinned to one version.
 */
const PYODIDE_VERSION = "0.26.4";
const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

let pyodide = null;
let runs = 0;

const say = (msg, transfer) => postMessage(msg, transfer || []);

async function fetchBytes(url) {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

async function start() {
  if (pyodide) return pyodide;
  say({ type: "status", key: "loadingPython" });
  try {
    importScripts(PYODIDE_URL + "pyodide.js");
    pyodide = await loadPyodide({ indexURL: PYODIDE_URL });
  } catch (err) {
    const e = new Error(String((err && err.message) || err));
    e.key = "noPython";                     // (offline, or the CDN blocked)
    throw e;
  }
  const log = (text) => say({ type: "log", text });
  pyodide.setStdout({ batched: log });
  pyodide.setStderr({ batched: log });
  pyodide.FS.mkdirTree("/lib");
  pyodide.FS.writeFile("/lib/runner.py", await fetchBytes("runner.py"));
  pyodide.runPython("import sys; sys.path.insert(0, '/lib')");
  return pyodide;
}

async function run(gid, rom, langs) {
  const py = await start();
  const base = `games/${gid}/`;
  const m = await (await fetch(base + "game.json", { cache: "no-cache" })).json();

  if (m.packages.length) {
    say({ type: "status", key: "loadingPackages" });
    await py.loadPackage(m.packages);
  }

  say({ type: "status", key: "loadingFiles" });
  const root = `/work/${gid}-${++runs}`;          // a fresh folder per run
  for (const d of m.dirs) py.FS.mkdirTree(`${root}/${d}`);
  await Promise.all(m.files.map(async (f) => py.FS.writeFile(`${root}/${f}`, await fetchBytes(base + f))));
  py.FS.writeFile(`${root}/${m.cwd}/${m.rom}`, new Uint8Array(rom));
  for (const l of langs) {
    py.FS.writeFile(`${root}/${m.cwd}/${m.languages.rom.replace("{code}", l.code)}`, new Uint8Array(l.rom));
  }

  say({ type: "status", key: "extracting" });
  py.globals.set("_root", root);
  py.globals.set("_manifest", JSON.stringify(m));
  py.globals.set("_codes", JSON.stringify(langs.map((l) => l.code)));
  const out = py.runPython("import json, runner\nrunner.run_all(_root, json.loads(_manifest), json.loads(_codes))");
  const data = py.FS.readFile(out);
  return { name: m.output, data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
}

onmessage = async (e) => {
  if (e.data.type !== "run") return;
  try {
    const { name, data } = await run(e.data.gid, e.data.rom, e.data.langs || []);
    say({ type: "done", name, data }, [data]);
  } catch (err) {
    const detail = String((err && err.message) || err);
    // (a Python error: its traceback, whose last line says what went wrong)
    const lines = detail.trim().split("\n").filter((l) => l.trim());
    say({ type: "error", key: err && err.key, message: lines[lines.length - 1] || detail, detail });
  }
};
