#!/usr/bin/env node
// Checks processor.js (the page's host for gwrg-dist-spec converter modules) against a
// module built around a synthetic ROM: run in .github/workflows/earthbound.yml.
//
//   node tools/test_processor.js <module.wasm> <rom> <expected output>
//
// It must make the expected file byte for byte, and refuse a ROM with one byte changed
// (the module checks the ROM's SHA-1 itself; the host must pass that failure on).
const fs = require("fs");
const path = require("path");
const { runProcessor } = require(path.join(__dirname, "..", "processor.js"));

(async () => {
  const [wasmPath, romPath, expectedPath] = process.argv.slice(2);
  if (!expectedPath) { console.error("usage: test_processor.js <module.wasm> <rom> <expected>"); process.exit(2); }
  const mod = await WebAssembly.compile(fs.readFileSync(wasmPath));
  const rom = new Uint8Array(fs.readFileSync(romPath));
  const expected = fs.readFileSync(expectedPath);

  const stages = [];
  const { outputs } = await runProcessor(mod, [rom], { onStage: (i, n, name) => stages.push(`${i + 1}/${n} ${name}`) });
  if (outputs.length !== 1) throw new Error(`${outputs.length} outputs`);
  if (!Buffer.from(outputs[0].data).equals(expected)) throw new Error(`${outputs[0].name} differs from the expected file`);
  console.log(`ok: ${outputs[0].name}, ${outputs[0].data.length} bytes, identical (stages: ${stages.join(", ")})`);

  const bad = rom.slice();
  bad[bad.length >> 1] ^= 0xff;
  let refused = null;
  try { await runProcessor(mod, [bad]); } catch (e) { refused = e.message; }
  if (!refused) throw new Error("a changed ROM was accepted");
  console.log(`ok: a changed ROM is refused (${refused})`);
})().catch((e) => { console.error(`FAIL: ${e.message}`); process.exit(1); });
