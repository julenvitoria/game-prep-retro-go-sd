#!/usr/bin/env node
/* The page's .chd maker, here: to try it and to compare what it makes (tools/test_chd.py).
 *
 *   tools/make_chd.mjs GAME.cue [GAME.chd]       (Node 20 or later, no packages)
 *
 * The same code the page runs (js/disc.js, js/chd.js), in one thread.
 */
import { createWriteStream, openAsBlob, readdirSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { findDisc } from "../js/disc.js";
import { ChdFile, discHunks, encodeJob, hashDisc, jobs } from "../js/chd.js";

const [cue, to] = process.argv.slice(2);
if (!cue) { console.error("make_chd.mjs GAME.cue [GAME.chd]"); process.exit(2); }

// what the user would choose: the .cue and the files beside it (or a .zip, on its own)
const dir = dirname(cue), names = /\.zip$/i.test(cue) ? [basename(cue)] : readdirSync(dir).filter((n) => n === basename(cue) || !/\.(cue|zip|chd)$/i.test(n));
const chosen = [];
for (const n of names) {
  const path = join(dir, n);
  if (statSync(path).isFile()) chosen.push(Object.assign(await openAsBlob(path), { name: n }));
}
const found = await findDisc(chosen);
if (!found || found.error) { console.error(found ? `${found.error}: ${found.args.join(", ")}` : "no disc"); process.exit(1); }

const t0 = performance.now(), files = [];
for (const f of found.files) files.push(await f.blob());
const chd = new ChdFile(found.disc), total = discHunks(found.disc);
for (const job of jobs(found.disc)) chd.add(await encodeJob(files, job));
const t1 = performance.now(), sum = await hashDisc(files, found.disc), t2 = performance.now();
const blob = chd.finish(sum), out = to || join(dir, `${found.stem}.chd`);
await pipeline(Readable.fromWeb(blob.stream()), createWriteStream(out));
const size = [...new Set(found.files.map((f) => f.name))].reduce((n, x) => n + found.files.find((f) => f.name === x).size, 0);
console.log(`${basename(out)}: "${found.title}", ${found.tracks} tracks, ${total} hunks, ${size} -> ${blob.size} bytes (${(100 * blob.size / size).toFixed(1)}%); ` +
  `compressing ${((t1 - t0) / 1000).toFixed(1)} s, SHA-1 ${((t2 - t1) / 1000).toFixed(1)} s`);
