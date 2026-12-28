/* Runs a game's extractor in Pyodide (Python in the browser), off the page's thread.
 *
 * In:  {type: "preload", packages, wasm, python}   start Python (and a game's libraries) and
 *                                       compile its WebAssembly ahead of time (python: false,
 *                                       a game without Python: Tomb Raider)
 *      {type: "run", gid, rom: ArrayBuffer, langs: [{code, rom: ArrayBuffer}], stem, parts, args}
 *      (a game whose step is a "processor", EarthBound's: its WebAssembly converter, run by
 *      processor.js, without Python)
 *      (parts: [{name, data}], the files of a game made of several, e.g. Another World's)
 *      (args: the chosen options' arguments, added to the game's Python step, e.g. --music 22050)
 *      (an OpenBOR pack comes as {name, data: Blob}, read from there as it is needed, and its .zip
 *      goes back as a Blob: they can be hundreds of MB)
 *      (stem: the input's name without extension, for a game whose output is "{stem}.whd";
 *      for a GameMaker game's loose files, the folder they go in, which names the pack)
 * Out: {type: "status", key}            loading python / packages / files, extracting
 *      {type: "log", text}              what the tool prints
 *      {type: "done", name, data}       the .dat (ArrayBuffer)
 *      {type: "error", key?, args, message, detail}   (key: a message the page has, e.g. noPython)
 *
 * Nothing is sent anywhere: the ROM and the result stay in this tab. Pyodide is served by
 * this site (pyodide/, from tools/fetch_pyodide.py); the jsDelivr CDN, same version, is only
 * a fallback if those files cannot be loaded.
 */
const PYODIDE_VERSION = "0.26.4";
const PYODIDE_URLS = [
  new URL("pyodide/", self.location).href,
  `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`,
];

importScripts("wasi.js", "zipw.js", "processor.js");

let ready = null;           // the Python being started (a promise), shared by preload and run
let lastErr = "";           // the last line a tool wrote to stderr (gmr_prep.py says why there)
let outLines = [];          // the last lines it printed, this step (prepare.py says there why it stops)
let errLines = [];          // every line it wrote there, this step (tic_prep.py: one per cart it could not make)
let running = false;        // status messages only while a run is on
let runs = 0;

const say = (msg, transfer) => postMessage(msg, transfer || []);
const status = (key) => { if (running) say({ type: "status", key }); };

async function fetchBytes(url) {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

async function boot() {
  let py = null, why = null;
  for (const indexURL of PYODIDE_URLS) {
    try {
      importScripts(indexURL + "pyodide.js");
      py = await loadPyodide({ indexURL });
      break;
    } catch (err) {
      why = why || String((err && err.message) || err);
    }
  }
  if (!py) {
    const e = new Error(why);
    e.key = "noPython";                     // (offline, and nothing cached yet)
    throw e;
  }
  const log = (text) => say({ type: "log", text });
  py.setStdout({ batched: (text) => { outLines.push(text); if (outLines.length > 50) outLines.shift(); log(text); } });
  py.setStderr({ batched: (text) => { lastErr = text; errLines.push(text); log(text); } });
  py.FS.mkdirTree("/lib");
  py.FS.writeFile("/lib/runner.py", await fetchBytes("runner.py"));
  py.registerJsModule("gwx_wasi", { run: (path, args) => runTool(py, path, JSON.parse(args)) });
  py.runPython("import sys; sys.path.insert(0, '/lib')");
  return py;
}

function start() {
  status("loadingPython");
  if (!ready) ready = boot().catch((e) => { ready = null; throw e; });   // (a failure can be retried)
  return ready;
}

async function packages(py, list) {
  if (!list.length) return;
  status("loadingPackages");
  await py.loadPackage(list, { messageCallback: () => {} });   // (already loaded: nothing to do)
}

// A tool's stdout can be thousands of lines (whd_gen): sent to the page in batches.
let pending = [];
function logLine(text) {
  pending.push(text);
  if (pending.length >= 200) flushLog();
}
function flushLog() {
  if (pending.length) say({ type: "log", text: pending.join("\n") });
  pending = [];
}

const modules = {};
async function wasmModule(url) {
  if (!modules[url]) {
    // (a tool built with WebAssembly's exception handling, Jazz Jackrabbit's, needs a browser
    // from 2025 on: Chrome 137, Firefox 131, Safari 18.4)
    modules[url] = WebAssembly.compile(await fetchBytes(url)).catch((err) => {
      delete modules[url];
      if (err instanceof WebAssembly.CompileError) err.key = "oldBrowser";
      throw err;
    });
  }
  return modules[url];
}

// A packer's native program (Wolf3D's wf_render, VVVVVV's vv_render), as WebAssembly: run by
// runner.py's subprocess bridge, on the Pyodide files its arguments name (absolute paths);
// what it writes goes back there. -> JSON {code, out} (out: its stdout and stderr)
// A file's bytes where Pyodide has them (its files are in memory), without a copy: to read only
function contents(py, path) {
  const node = py.FS.lookupPath(path, { follow: true }).node;
  return node.contents instanceof Uint8Array ? node.contents.subarray(0, node.usedBytes) : py.FS.readFile(path);
}

const tools = {};           // file name -> compiled module, for the step that is running
function runTool(py, path, args) {
  const mod = tools[path.split("/").pop()];
  if (!mod) return JSON.stringify({ code: 127, out: `${path}: not loaded\n` });
  const files = {}, lines = [];
  for (const a of args) {
    if (!a.startsWith("/")) continue;
    const p = py.FS.analyzePath(a);
    if (p.exists && !py.FS.isDir(p.object.mode)) files[a.slice(1)] = contents(py, a);
  }
  const r = runWasi(mod, args, files, { stdout: (l) => lines.push(l), stderr: (l) => lines.push(l) });
  for (const [n, d] of Object.entries(r.files)) {
    const full = "/" + n, dir = full.slice(0, full.lastIndexOf("/"));
    if (dir) py.FS.mkdirTree(dir);
    py.FS.writeFile(full, d, { canOwn: true });
  }
  return JSON.stringify({ code: r.code, out: lines.map((l) => l + "\n").join("") });
}

// A GameMaker game (gmr): its archive (.zip / .apk / .exe) as it is, in gm.dir, or its loose
// files (the data.win and those beside it) in a folder named for the game, which gmr_prep.py
// names the pack after. -> the path its step takes as {input}
function gmInput(py, m, work, stem, parts) {
  const isArchive = (n) => m.gm.archives.some((e) => n.toLowerCase().endsWith(e));
  if (parts.length === 1 && isArchive(parts[0].name)) {
    py.FS.writeFile(`${work}/${m.gm.dir}/${parts[0].name}`, new Uint8Array(parts[0].data));
    return `${m.gm.dir}/${parts[0].name}`;
  }
  const folder = `${m.gm.dir}/${stem.replace(/[\/\\]/g, "_") || "game"}`;
  py.FS.mkdirTree(`${work}/${folder}`);
  for (const p of parts) {
    // (a dropped folder's subfolders: their files keep their paths, as the game opens them)
    const at = `${work}/${folder}/${p.name.split("/").filter((x) => x && x !== "..").join("/")}`;
    py.FS.mkdirTree(at.slice(0, at.lastIndexOf("/")));
    py.FS.writeFile(at, new Uint8Array(p.data));
  }
  return folder;
}

// Why prepare.py did not make an OpenBOR game: what it printed, not the traceback. The two reasons a
// person can do something about have a message of the page's own.
function pakError(err) {
  const detail = String((err && err.message) || err), said = outLines.join("\n");
  const later = /needs a newer OpenBOR .*: its scripts use (.*)\.$/m.exec(said);
  const why = /RuntimeError: the extractor stopped with code ([^]*)/.exec(detail);
  const e = new Error((why ? why[1] : detail.trim().split("\n").pop()).trim());
  if (later) { e.key = "borLater"; e.args = [later[1]]; }
  else if (/MemoryError|out of memory|allocation failed|Invalid typed array length|cannot enlarge memory/i.test(detail)) e.key = "borMemory";
  e.detail = `${said}\n${detail}`;
  return e;
}

// The files a step wrote that match its `outs` (paths from the work folder): one, or a .zip
// of them under zipDir, named for the first.
function collectOuts(py, work, step) {
  const outs = new RegExp(step.outs), made = [];
  const walk = (rel) => {
    for (const n of py.FS.readdir(`${work}/${rel}`)) {
      if (n === "." || n === "..") continue;
      const r = rel ? `${rel}/${n}` : n;
      if (py.FS.isDir(py.FS.stat(`${work}/${r}`).mode)) walk(r);
      else if (outs.test(r)) made.push(r);
    }
  };
  walk(step.outs.match(/^\^([\w-]+)\//) ? step.outs.match(/^\^([\w-]+)\//)[1] : "");
  made.sort();
  if (!made.length) return null;
  const stem = made[0].split("/").pop().replace(/\.[^.]*$/, "");
  if (step.zipFrom) {           // (their paths kept, from zipFrom on: roms/tic80/x.tic, covers/tic80/x.img)
    return { stem, data: makeZip(made.map((r) => ({ name: r.slice(step.zipFrom.length), data: contents(py, `${work}/${r}`) })), step.blob) };
  }
  if (!step.zipDir) return { stem, data: py.FS.readFile(`${work}/${made[0]}`) };
  return { stem, data: makeZip(made.map((r) => ({ name: `${step.zipDir}/${r.split("/").pop()}`, data: py.FS.readFile(`${work}/${r}`) }))) };
}

// A game that converts a file (Doom's IWAD, Neo Geo's .gno): its steps, as the port runs them.
async function runSteps(py, m, base, rom, stem, parts, args) {
  await packages(py, m.packages || []);
  status("loadingFiles");
  const root = `/work/${m.id}-${++runs}`;
  for (const d of m.dirs) py.FS.mkdirTree(`${root}/${d}`);
  await Promise.all(m.files.map(async (f) => py.FS.writeFile(`${root}/${f}`, await fetchBytes(base + f))));
  const work = `${root}/${m.cwd}`;
  const dir = (m.folder || m.zip || {}).dir;       // (a zip game: its .zip, as it is, in there)
  let input = null, inputs = [];
  if (m.gm) input = gmInput(py, m, work, stem, parts);
  else if (m.tic) {            // (TIC-80: the carts, each a file, all in one run)
    const used = new Set();
    for (const p of parts) {
      let n = p.name.split("/").pop();
      while (used.has(n.toLowerCase())) n = "_" + n;
      used.add(n.toLowerCase());
      py.FS.writeFile(`${work}/${m.tic.dir}/${n}`, new Uint8Array(p.data));
      inputs.push(`${m.tic.dir}/${n}`);
    }
  }
  else if (m.pak) {            // (OpenBOR: the pack stays where it is, seen as a file)
    py.FS.mount(py.FS.filesystems.WORKERFS, { blobs: [{ name: "game.pak", data: parts[0].data }] }, `${work}/${m.pak.dir}`);
    input = `${m.pak.dir}/game.pak`;
  }
  else if (dir) for (const p of parts) py.FS.writeFile(`${work}/${dir}/${p.name}`, new Uint8Array(p.data));
  else py.FS.writeFile(`${work}/${m.input}`, new Uint8Array(rom));
  status("extracting");
  let out = null, outName = null, note = null, noteKey = null;
  for (const step of m.steps) {
    if (step.python) {
      for (const t of step.tools || []) tools[t] = await wasmModule(`${base}${m.cwd ? m.cwd + "/" : ""}${t}`);
      // (prepare.py looks for its programs before it runs them: they are there, in name)
      if (m.pak) for (const t of step.tools || []) py.FS.writeFile(`${work}/${t}`, "");
      py.globals.set("_root", root);
      py.globals.set("_manifest", JSON.stringify(m));
      py.globals.set("_argv", JSON.stringify([...step.python.flatMap((a) => (a === "{inputs}" ? inputs : [a.replace("{input}", input).replace("{stem}", stem)])), ...args]));
      lastErr = "";
      errLines = [];
      outLines = [];
      try {
        py.runPython("import json, runner\nrunner.run(_root, json.loads(_manifest), json.loads(_argv), output=False)");
      } catch (err) {
        // (gmr_prep.py stops with its reason on stderr, "gmr_prep: ...": that, not the traceback)
        const why = /^gmr_prep: (.*)/.exec(lastErr.trim());
        if (why) { const e = new Error(why[1]); e.detail = String(err && err.message || err); throw e; }
        if (m.pak) throw pakError(err);
        // (a step that makes several files and goes on past one it cannot make, tic_prep.py:
        // what it made, with its lines about the others; none made, its reason)
        const r = step.partial && step.outs && collectOuts(py, work, step);
        const lines = errLines.join("\n").split("\n").map((l) => l.trim().replace(/^[^:\s]*\//, "")).filter((l) => l && !/^\s*!/.test(l) && !/Traceback|^\s*File |RuntimeError|^\s+/.test(l));
        if (!r) {
          if (step.partial && lines.length) { const e = new Error(lines.join("\n")); e.detail = String(err && err.message || err); throw e; }
          throw err;
        }
        note = lines.join("\n");
      }
      if (step.out) out = py.FS.readFile(`${work}/${step.out}`);
      if (step.outs) {
        const r = collectOuts(py, work, step);
        // (gmr_prep.py goes on without the sounds it does not find: which ones)
        const mute = m.gm && /^sounds NOT found, silent in the pack: (.*)$/m.exec(outLines.join("\n"));
        if (mute) { note = mute[1]; noteKey = "gmSounds"; }
        if (r) { out = r.data; outName = m.output.replace("{stem}", m.tic || m.pak ? stem : r.stem); }
      }
    } else if (step.wasm) {
      // its files: those the step names, from the work folder
      const files = {};
      for (const a of step.args) {
        const n = a.replace(/^\//, "");
        if (!a.startsWith("-") && py.FS.analyzePath(`${work}/${n}`).exists) files[n] = py.FS.readFile(`${work}/${n}`);
      }
      let lastErr = "", lastOut = "";
      const r = runWasi(await wasmModule(base + step.wasm), step.args, files, {
        stdout: (l) => { lastOut = l.trim() || lastOut; logLine(l); },
        stderr: (l) => { lastErr = l.trim() || lastErr; logLine(l); },
      });
      flushLog();
      // (whd_gen says why on stderr, or as its last line of output)
      if (r.code !== 0) throw new Error(`${step.wasm.replace(".wasm", "")}: ${lastErr || lastOut || "exit " + r.code}`);
      out = r.files[step.out];
      if (out) py.FS.writeFile(`${work}/${step.out}`, out);
    }
  }
  if (!out) throw new Error("no output");
  if (out instanceof Blob) return { name: outName, note, noteKey, data: out };
  return { name: outName || m.output.replace("{stem}", stem), note, noteKey, data: out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) };
}

// A game whose steps are all WebAssembly (Tomb Raider): no Python, files in memory. Its tool
// sees the chosen files under folder.dir, and what it writes matching `outs` is the result:
// one file, or a .zip of them (under zipDir) when there are several.
async function runWasmOnly(m, base, parts) {
  status("loadingFiles");
  let files = {};
  for (const p of parts) {
    const n = m.folder.upper ? p.name.toUpperCase() : p.name;
    files[`${m.folder.dir}/${n}`] = new Uint8Array(p.data);
  }
  status("extracting");
  let result = null;
  for (const step of m.steps) {
    let lastErr = "", lastOut = "";
    const r = runWasi(await wasmModule(base + step.wasm), step.args, files, {
      stdout: (l) => { lastOut = l.trim() || lastOut; logLine(l); },
      stderr: (l) => { lastErr = l.trim() || lastErr; logLine(l); },
    });
    flushLog();
    if (r.code !== 0) throw new Error(`${step.wasm.replace(".wasm", "")}: ${lastErr || lastOut || "exit " + r.code}`);
    const outs = new RegExp(step.outs);
    const made = Object.keys(r.files).filter((n) => outs.test(n)).sort();
    if (!made.length) throw new Error(`${step.wasm.replace(".wasm", "")}: ${lastErr || lastOut || "no output"}`);
    result = step.zipDir
      ? makeZip(made.map((n) => ({ name: `${step.zipDir}/${n.split("/").pop()}`, data: r.files[n] })))
      : r.files[made[0]];
    files = { ...files, ...r.files };
  }
  return { name: m.output, data: result.buffer.slice(result.byteOffset, result.byteOffset + result.byteLength) };
}

// A game whose converter is a gwrg-dist-spec processor module (EarthBound's): the ROM in,
// its file out, no Python. The ROM goes without a copier header (the module wants it bare).
// step.out is the module's own name for its output ("assets"); it is saved as m.output.
async function runProcessorGame(m, base, rom) {
  status("loadingFiles");
  const step = m.steps[0];
  const mod = await wasmModule(base + step.processor);
  let data = new Uint8Array(rom);
  if ((data.length & 0xfffff) === 0x200) data = data.subarray(0x200);
  status("extracting");
  const { outputs, warnings } = await runProcessor(mod, [data], {
    maxOutputBytes: step.maxOutputBytes, expected: [step.out],
    onStage: (i, n, name) => logLine(`[${i + 1}/${n}] ${name}`),
  });
  for (const w of warnings) logLine(`warning: ${w}`);
  flushLog();
  const out = outputs[0].data;
  return { name: m.output, data: out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) };
}

async function run(gid, rom, langs, stem, parts, args) {
  const base = `games/${gid}/`;
  const m = await (await fetch(base + "game.json", { cache: "no-cache" })).json();
  if (m.steps && m.steps.every((s) => s.processor)) return runProcessorGame(m, base, rom);
  if (m.steps && m.steps.every((s) => s.wasm)) return runWasmOnly(m, base, parts);
  const py = await start();
  if (m.steps) return runSteps(py, m, base, rom, stem, parts, args);
  await packages(py, m.packages);

  status("loadingFiles");
  const root = `/work/${gid}-${++runs}`;          // a fresh folder per run
  for (const d of m.dirs) py.FS.mkdirTree(`${root}/${d}`);
  await Promise.all(m.files.map(async (f) => py.FS.writeFile(`${root}/${f}`, await fetchBytes(base + f))));
  py.FS.writeFile(`${root}/${m.cwd}/${m.rom}`, new Uint8Array(rom));
  for (const l of langs) {
    py.FS.writeFile(`${root}/${m.cwd}/${m.languages.rom.replace("{code}", l.code)}`, new Uint8Array(l.rom));
  }

  status("extracting");
  py.globals.set("_root", root);
  py.globals.set("_manifest", JSON.stringify(m));
  py.globals.set("_codes", JSON.stringify(langs.map((l) => l.code)));
  const out = py.runPython("import json, runner\nrunner.run_all(_root, json.loads(_manifest), json.loads(_codes))");
  const data = py.FS.readFile(out);
  return { name: m.output, data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
}

onmessage = async (e) => {
  const m = e.data;
  if (m.type === "preload") {
    // quietly: a failure here shows up, with its message, when the user presses the button
    for (const w of m.wasm || []) wasmModule(w).catch(() => {});
    if (m.python !== false) start().then((py) => packages(py, m.packages || [])).catch(() => {});
    return;
  }
  if (m.type !== "run") return;
  running = true;
  try {
    const { name, data, note, noteKey } = await run(m.gid, m.rom, m.langs || [], m.stem || "out", m.parts || [], m.args || []);
    say({ type: "done", name, data, note, noteKey }, data instanceof Blob ? [] : [data]);
  } catch (err) {
    const detail = (err && err.detail) || String((err && err.message) || err);
    // (a Python error: its traceback, whose last line says what went wrong)
    const lines = detail.trim().split("\n").filter((l) => l.trim());
    say({ type: "error", key: err && err.key, args: (err && err.args) || [], message: (err && err.detail && err.message) || lines[lines.length - 1] || detail, detail });
  } finally {
    flushLog();
    running = false;
  }
};
