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
 *      (stem: the input's name without extension, for a game whose output is "{stem}.whd")
 * Out: {type: "status", key}            loading python / packages / files, extracting
 *      {type: "log", text}              what the tool prints
 *      {type: "done", name, data}       the .dat (ArrayBuffer)
 *      {type: "error", key?, message, detail}   (key: a message the page has, e.g. noPython)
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
  py.setStdout({ batched: log });
  py.setStderr({ batched: log });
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
const tools = {};           // file name -> compiled module, for the step that is running
function runTool(py, path, args) {
  const mod = tools[path.split("/").pop()];
  if (!mod) return JSON.stringify({ code: 127, out: `${path}: not loaded\n` });
  const files = {}, lines = [];
  for (const a of args) {
    if (!a.startsWith("/")) continue;
    const p = py.FS.analyzePath(a);
    if (p.exists && !py.FS.isDir(p.object.mode)) files[a.slice(1)] = py.FS.readFile(a);
  }
  const r = runWasi(mod, args, files, { stdout: (l) => lines.push(l), stderr: (l) => lines.push(l) });
  for (const [n, d] of Object.entries(r.files)) {
    const full = "/" + n, dir = full.slice(0, full.lastIndexOf("/"));
    if (dir) py.FS.mkdirTree(dir);
    py.FS.writeFile(full, d);
  }
  return JSON.stringify({ code: r.code, out: lines.map((l) => l + "\n").join("") });
}

// A game that converts a file (Doom's IWAD, Neo Geo's .gno): its steps, as the port runs them.
async function runSteps(py, m, base, rom, stem, parts, args) {
  status("loadingFiles");
  const root = `/work/${m.id}-${++runs}`;
  for (const d of m.dirs) py.FS.mkdirTree(`${root}/${d}`);
  await Promise.all(m.files.map(async (f) => py.FS.writeFile(`${root}/${f}`, await fetchBytes(base + f))));
  const work = `${root}/${m.cwd}`;
  const dir = (m.folder || m.zip || {}).dir;       // (a zip game: its .zip, as it is, in there)
  if (dir) for (const p of parts) py.FS.writeFile(`${work}/${dir}/${p.name}`, new Uint8Array(p.data));
  else py.FS.writeFile(`${work}/${m.input}`, new Uint8Array(rom));
  status("extracting");
  let out = null;
  for (const step of m.steps) {
    if (step.python) {
      for (const t of step.tools || []) tools[t] = await wasmModule(`${base}${m.cwd ? m.cwd + "/" : ""}${t}`);
      py.globals.set("_root", root);
      py.globals.set("_manifest", JSON.stringify(m));
      py.globals.set("_argv", JSON.stringify([...step.python, ...args]));
      py.runPython("import json, runner\nrunner.run(_root, json.loads(_manifest), json.loads(_argv), output=False)");
      if (step.out) out = py.FS.readFile(`${work}/${step.out}`);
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
  return { name: m.output.replace("{stem}", stem), data: out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) };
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

// A GameMaker Studio game (gmrunner): gmrunner's own gmr_prep.py, with numpy and Pillow from
// Pyodide and a `soundfile` that runs libsndfile as WebAssembly (games/gmr/web/). The download
// as it is (or the folder's files) goes to web/in/; the result is its JSON (--json): the pack
// and its .keys, returned in a .zip as roms/gmr/NAME.gmr and NAME.keys, or its error.
async function runGm(py, m, base, parts) {
  await packages(py, m.packages);
  status("loadingFiles");
  const root = `/work/${m.id}-${++runs}`;
  for (const d of m.dirs) py.FS.mkdirTree(`${root}/${d}`);
  await Promise.all(m.files.map(async (f) => py.FS.writeFile(`${root}/${f}`, await fetchBytes(base + f))));
  const work = `${root}/${m.cwd}`;
  const step = m.steps[0];
  for (const t of step.tools || []) tools[t] = await wasmModule(`${base}${m.cwd}/${t}`);
  const archive = parts.length === 1 && m.gm.archives.some((e) => parts[0].name.toLowerCase().endsWith(e));
  const argv = [...step.python];
  if (archive) {
    py.FS.writeFile(`${work}/in/${parts[0].name}`, new Uint8Array(parts[0].data));
    argv.push(`in/${parts[0].name}`);
  } else {
    py.FS.mkdirTree(`${work}/in/game`);
    for (const p of parts) py.FS.writeFile(`${work}/in/game/${p.name}`, new Uint8Array(p.data));
    argv.push("in/game", "--name", "game");
  }
  argv.push("--out-dir", "out", "--json");
  status("extracting");
  py.globals.set("_root", root);
  py.globals.set("_manifest", JSON.stringify(m));
  py.globals.set("_argv", JSON.stringify(argv));
  const printed = py.runPython([
    "import io, json, contextlib, runner",
    "_out = io.StringIO()",
    "with contextlib.redirect_stdout(_out):",
    "    try:",
    "        runner.run(_root, json.loads(_manifest), json.loads(_argv), output=False)",
    "        _why = ''",
    "    except RuntimeError as e:",
    "        _why = str(e)",
    "json.dumps([_out.getvalue(), _why])"].join("\n"));
  const [stdout, why] = JSON.parse(printed);
  const lines = stdout.trim().split("\n").filter((l) => l.trim());
  let r = null;
  try { r = JSON.parse(lines[lines.length - 1]); } catch (e) { /* (no result: said below) */ }
  if (!r) throw new Error(`gmr_prep.py: no result${why ? " (" + why + ")" : ""}${stdout ? ": " + stdout.trim() : ""}`);
  if (!r.ok) throw new Error(r.error);
  const read = (p) => py.FS.readFile(p.startsWith("/") ? p : `${work}/${p}`);
  const files = [{ name: `roms/gmr/${r.name}.gmr`, data: read(r.out) }];
  if (r.keys_file) files.push({ name: `roms/gmr/${r.name}.keys`, data: read(r.keys_file) });
  const zip = makeZip(files);
  for (const w of r.warnings || []) logLine(`warning: ${w}`);
  flushLog();
  return { name: m.output.replace("{stem}", r.name), data: zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength),
           info: { name: r.name, bytes: r.bytes, music: r.music, warnings: r.warnings || [] } };
}

async function run(gid, rom, langs, stem, parts, args) {
  const base = `games/${gid}/`;
  const m = await (await fetch(base + "game.json", { cache: "no-cache" })).json();
  if (m.gm) return runGm(await start(), m, base, parts);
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
    const { name, data, info } = await run(m.gid, m.rom, m.langs || [], m.stem || "out", m.parts || [], m.args || []);
    say({ type: "done", name, data, info }, [data]);
  } catch (err) {
    const detail = String((err && err.message) || err);
    // (a Python error: its traceback, whose last line says what went wrong)
    const lines = detail.trim().split("\n").filter((l) => l.trim());
    say({ type: "error", key: err && err.key, message: lines[lines.length - 1] || detail, detail });
  } finally {
    flushLog();
    running = false;
  }
};
