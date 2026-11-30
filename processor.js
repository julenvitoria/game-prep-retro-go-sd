/* Runs a "processor" module: a zero-import WebAssembly converter following gwrg-dist-spec's
 * processor ABI ("wasm", version 1), such as EarthBound's (BrianPugh/retro-go-sd-earthbound,
 * tools/converter). The module takes the input files and hands back named outputs; it
 * checks its own input (the ROM's SHA-1) and output (the .dat's SHA-256) and fails rather
 * than make a wrong file.
 *
 * Modelled on that repo's tools/page/extract.mjs (the host its own page uses): the module
 * is instantiated with NO imports, so it cannot reach anything but the bytes it is given,
 * and everything it returns (lengths, names, messages) is checked before it is used.
 *
 * Loaded by worker.js (importScripts) and by tools/test_processor.js (Node, in the
 * EarthBound workflow, against a module built around a synthetic ROM).
 */
const PROCESSOR_ABI = 1;
const PROCESSOR_SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * @param {WebAssembly.Module} mod   the compiled module
 * @param {Uint8Array[]} inputs      the input files (which is which: the module decides)
 * @param {{maxOutputBytes?: number, expected?: string[], onStage?: (i, n, name) => void}} opts
 * @returns {Promise<{outputs: {name: string, data: Uint8Array}[], warnings: string[]}>}
 */
async function runProcessor(mod, inputs, opts = {}) {
  const max = opts.maxOutputBytes || 64 * 1024 * 1024;
  const instance = await WebAssembly.instantiate(mod, {});   // (asks for anything: throws)
  const x = instance.exports;
  const abi = x.abi_version() >>> 0;
  if (abi !== PROCESSOR_ABI) throw new Error(`converter ABI ${abi}, this page runs ${PROCESSOR_ABI}`);
  if (!inputs.length || inputs.length > 16) throw new Error("bad number of input files");

  x.input_clear();
  for (const f of inputs) {
    const ptr = x.alloc(f.length);
    new Uint8Array(x.memory.buffer, ptr, f.length).set(f);   // (re-read: alloc can grow memory)
    x.input_add(ptr, f.length);
  }

  const read = (p, n, what) => {
    const len = n >>> 0, buf = x.memory.buffer;
    if (len > max) throw new Error(`converter: ${len} bytes for ${what}, over the limit`);
    if ((p >>> 0) + len > buf.byteLength) throw new Error(`converter: ${what} out of bounds`);
    return new Uint8Array(buf, p >>> 0, len).slice();
  };
  const text = (p, n, what) => new TextDecoder().decode(read(p, n, what));

  // the stepped run, as extract.mjs drives it (progress between the stages)
  const stages = x.stage_count() >>> 0;
  let status = x.run_begin(0) >>> 0;
  if (status === 0) {
    for (;;) {
      const i = x.stage_index() >>> 0;
      if (opts.onStage && i < stages) {
        opts.onStage(i, stages, text(x.stage_name_ptr(i), Math.min(x.stage_name_len(i) >>> 0, 255), "stage name"));
      }
      const step = x.run_step() >>> 0;
      if (step === 0) break;
      if (step !== 1) { status = step; break; }
    }
  }
  if (status !== 0) {
    throw new Error(text(x.error_ptr(), Math.min(x.error_len() >>> 0, 4096), "error") || `converter failed (${status})`);
  }

  const count = x.output_count() >>> 0;
  if (!count || count > 64) throw new Error(`converter made ${count} files`);
  const outputs = [];
  for (let i = 0; i < count; i++) {
    const name = text(x.output_name_ptr(i), Math.min(x.output_name_len(i) >>> 0, 255), "output name");
    if (!PROCESSOR_SAFE_NAME.test(name) || name.includes("..")) throw new Error(`converter: bad output name ${JSON.stringify(name)}`);
    outputs.push({ name, data: read(x.output_ptr(i), x.output_len(i), name) });
  }
  if (opts.expected) {
    const got = outputs.map((o) => o.name).sort().join(","), want = [...opts.expected].sort().join(",");
    if (got !== want) throw new Error(`converter made [${got}], expected [${want}]`);
  }
  const warn = text(x.warnings_ptr(), Math.min(x.warnings_len() >>> 0, 65536), "warnings");
  return { outputs, warnings: warn ? warn.split("\n") : [] };
}

if (typeof module !== "undefined") module.exports = { runProcessor };
