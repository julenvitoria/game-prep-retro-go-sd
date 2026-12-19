#!/usr/bin/env node
/* The page's .chd maker, here: to try it and to compare what it makes (tools/test_chd.py).
 *
 *   tools/make_chd.mjs GAME.cue [GAME.chd]       (Node 20 or later, no packages)
 *   tools/make_chd.mjs OTHER.chd GAME.chd        a .chd made again, as the page does with chdman's
 *                                                (here also one the core already takes)
 *
 * The same code the page runs (js/disc.js, js/chd.js, js/mp3.js, js/chdread.js), in one thread.
 */
import { createWriteStream, openAsBlob, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { findDisc, readChd } from "../js/disc.js";
import { ChdFile, discHunks, encodeJob, jobs } from "../js/chd.js";

const [cue, to] = process.argv.slice(2);
if (!cue) { console.error("make_chd.mjs GAME.cue [GAME.chd]"); process.exit(2); }

// what the user would choose: the .cue and the files beside it (or a .zip, on its own)
const dir = dirname(cue), names = /\.(zip|chd)$/i.test(cue) ? [basename(cue)] : readdirSync(dir).filter((n) => n === basename(cue) || !/\.(cue|zip|chd)$/i.test(n));
const chosen = [];
for (const n of names) {
  const path = join(dir, n);
  if (statSync(path).isFile()) chosen.push(Object.assign(await openAsBlob(path), { name: n }));
}
const found = /\.chd$/i.test(cue) ? await readChd({ name: chosen[0].name, blob: async () => chosen[0] }) : await findDisc(chosen);
if (!found || found.error) { console.error(found ? `${found.error}: ${found.args.join(", ")}` : "no disc"); process.exit(1); }

const out = to || join(dir, `${found.stem}.chd`);
if (resolve(out) === resolve(cue)) { console.error("give another name for the new .chd"); process.exit(2); }
const t0 = performance.now(), files = [];
for (const f of found.files) files.push(await f.blob());
const chd = new ChdFile(found.disc), total = discHunks(found.disc);
for (const job of jobs(found.disc)) chd.add(await encodeJob(files, job));
const blob = await chd.finish(), t1 = performance.now();
await pipeline(Readable.fromWeb(blob.stream()), createWriteStream(out));
const size = [...new Set(found.files.map((f) => f.name))].reduce((n, x) => n + found.files.find((f) => f.name === x).size, 0);
console.log(`${basename(out)}: "${found.title}", ${found.tracks} tracks, ${total} hunks, ${size} -> ${blob.size} bytes (${(100 * blob.size / size).toFixed(1)}%); ` +
  `${((t1 - t0) / 1000).toFixed(1)} s`);
