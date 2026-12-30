/* The page: pick a ROM (plus, for Zelda 3, translated ROMs) or a Doom IWAD, tell the game by
 * its SHA-1 (an IWAD by its header), run its extractor (worker.js) and hand back the file with
 * where it goes on the SD card. Games come from games/index.json and each
 * games/<id>/game.json (written by tools/vendor.py). */

import { LANGS, initialLang, saveLang, setLang as setI18n, t, applyTexts } from "./i18n.js";
import { applyPatch, unzip, isPatchName, isZipName } from "./patch.js";
import { findDisc, makeChd } from "./disc.js";
import { findPack } from "./openbor.js";
import { scan, defaults, makeZip, cardName } from "./dos.js";
import { show as showDos } from "./dosui.js";
import { unpacked } from "./archive.js";
import { forget, sweep } from "./scratch.js";

// Zelda 3's languages, named in the page's language ("fr-c" -> zl_frc).
const langName = (code) => t("zl_" + code.replace("-", ""));

const $ = (id) => document.getElementById(id);
let games = [];            // the manifests
let current = null;        // {game, rom, sha1, name, langs: [{code, rom, name}], ignored: [names]}
let lastStatus = null, lastError = null, lastDone = null;
let worker = null, timer = null;
let disc = null;           // a disc's .chd being made, or the last one: {stop, url}
let opening = null;        // a .7z being opened: what stops it
let percent = 0;           // of what is being done

function useLang(l) {
  setI18n(l);
  $("lang").value = l;
  applyTexts();
  renderGames();
  if (lastStatus) status(lastStatus);
  if (lastError) showError(lastError);
  if (lastDone) showDone(lastDone);
  if (current) showPicked();
}

// Doom: a "wad" game takes any IWAD, named by the port's SHA-1 list or by its first map,
// as the port's wad_plan.py does. -> {label, warn} or {error}
function lumpNames(buf) {
  const v = new DataView(buf);
  if (buf.byteLength < 12) return [];
  const n = v.getInt32(4, true), dir = v.getInt32(8, true), names = [];
  if (n < 0 || dir < 0 || dir + n * 16 > buf.byteLength) return [];
  const b = new Uint8Array(buf);
  for (let i = 0; i < n; i++) {
    let s = "";
    for (let k = 0; k < 8; k++) { const c = b[dir + i * 16 + 8 + k]; if (!c) break; s += String.fromCharCode(c); }
    names.push(s.toUpperCase());
  }
  return names;
}
function classifyWad(g, buf, h) {
  if (g.sha1[h]) return { label: g.sha1[h] };
  if (!g.maps) {                                       // (a .gno: its game name is in its header)
    const name = String.fromCharCode(...new Uint8Array(buf.slice(8, 16))).replace(/[\0 ]+$/, "");
    return { label: t("gnoLabel", name || "?") };
  }
  const names = new Set(lumpNames(buf));
  for (const [map, label] of Object.entries(g.maps)) if (names.has(map)) return { label, warn: t("doomUnknown", label) };
  return { error: "notDoom" };
}
// A game that converts a file (Doom's IWAD, Neo Geo's .gno) is told by its first bytes.
const isFileGame = (g) => !!(g.magic || g.folder || g.zip || g.gm || g.disc || g.tic || g.pak || g.dos);
const hasMagic = (g, buf) => String.fromCharCode(...new Uint8Array(buf.slice(0, g.magic.length))) === g.magic;
const magicOf = (buf) => String.fromCharCode(...new Uint8Array(buf.slice(0, 4)));
const ui = (g, k, fallback) => (g && g.ui && g.ui[k]) || fallback;
const stemOf = (name) => name.replace(/\.[^.]*$/, "") || "out";
const sdPath = (g, stem) => g.sd_path.replace("{stem}", stem);

function renderGames() {
  $("games").innerHTML = games.map((g) => {
    // what to upload, in words (up_<id>), then the details: the exact ROMs / IWADs it knows
    // (on a phone the table has no header row: the cell says what it is)
    let roms = `<span class="cell-label">${t("colRom")}${/^(zh|ja)/.test(document.documentElement.lang) ? "：" : ": "}</span>` + t("up_" + g.id);
    const known = Object.values(g.sha1);
    if (known.length && !["smw", "zelda3", "earthbound"].includes(g.id)) roms += `<br><span class="muted">${known.join(", ")}</span>`;
    if (g.languages) {
      const codes = [...new Set(Object.values(g.languages.sha1).map((v) => v[0]))];
      roms += `<br><span class="muted">${t("plusLangs", codes.map(langName).join(", "))}</span>`;
    }
    const port = g.port.replace("https://github.com/", "");
    // (a port with its own conversion page: offered too, as the other way to make the file)
    const own = g.page ? `<br><a class="muted" href="${g.page.url}" target="_blank" rel="noopener">${t("ownPage", g.page.by)}</a>` : "";
    return `<tr><td>${g.name}<br><span class="muted">${t(ui(g, "via", "via"), `<a href="${g.port}">${port}</a>`, g.core_commit.slice(0, 7))}</span>${own}</td>` +
           `<td>${roms}</td><td><span class="muted put-at">${t("putAt")}</span><code class="path">${sdPath(g, "*").replace(/\//g, "/<wbr>")}</code></td></tr>`;
  }).join("");
}

function stripHeader(buf) {
  return (buf.byteLength & 0xfffff) === 0x200 ? buf.slice(0x200) : buf;
}

async function sha1(buf) {
  const h = await crypto.subtle.digest("SHA-1", buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

function reset() {
  dropDisc();
  forget();                                        // (what was made for the last choice)
  endBusy();
  ["picked", "unknown", "done", "failed", "dosBtn", "dosLink"].forEach((id) => { $(id).hidden = true; });
  lastError = lastDone = null;
  $("log").textContent = "";
  logLines = [];
  $("logBox").hidden = true;
}

// A MAME Neo Geo set: its ROMs are named by chip (201-p1.p1, 201-c1.c1, 201-m1.m1, 201-s1.s1,
// 201-v1.v1...). Only then is a .zip that no game took said to be one, to copy as it is.
async function isNeoSet(buf) {
  const kinds = new Set();
  await unzip(buf, (n) => {
    const m = /(?:^|[-_.])([pcmsv])\d{1,2}(?:\.[a-z0-9]+)?$/i.exec(n.split("/").pop());
    if (m) kinds.add(m[1].toLowerCase());
    return false;
  }).catch(() => {});
  return kinds.has("p") && kinds.has("c") && kinds.has("m");
}

// GameMaker Studio (gmrunner): a data file is a FORM whose first chunk is GEN8 (any name:
// data.win, game.droid...), its bytecode at byte 17 and the game's name at GEN8 + 0x28, as
// gmr_prep.py and gmwin.py read them. -> {bytecode, name} or null
function gmHead(buf) {
  if (buf.byteLength < 0x60) return null;
  const b = new Uint8Array(buf), v = new DataView(buf);
  const tag = (o) => String.fromCharCode(...b.subarray(o, o + 4));
  if (tag(0) !== "FORM" || tag(8) !== "GEN8") return null;
  let name = "";
  const p = v.getUint32(16 + 0x28, true);
  for (let i = p; p && i < Math.min(b.length, p + 64) && b[i]; i++) name += String.fromCharCode(b[i]);
  return { bytecode: b[17], name };
}
const gmArchive = (g, n) => g.gm.archives.some((e) => n.toLowerCase().endsWith(e));

// A GameMaker game among the chosen files: its data file loose (with the files beside it, the
// game's included files), or its archive as it is (.zip, Android .apk, Windows .exe), told by
// the data file's name inside. -> a `current`, or null if none is one
async function pickGm(g, loose) {
  const names = new Set(g.gm.data);
  const [lo, hi] = g.gm.bytecode;
  const head = (h) => h && (h.bytecode < lo || h.bytecode > hi)
    ? { error: "gmBytecode", errorArgs: [h.bytecode], items: loose, bases: [], langs: [], ignored: [] } : null;
  const plain = loose.filter((it) => !gmArchive(g, it.name));
  const datas = plain.map((it) => ({ it, h: gmHead(it.rom) })).filter((x) => x.h);
  if (datas.length) {
    const { it, h } = datas.reduce((a, x) => (x.it.rom.byteLength > a.it.rom.byteLength ? x : a));
    const bad = head(h);
    if (bad) return bad;
    const stem = h.name || stemOf(it.name);
    // the game: the data file and the files beside it, or the whole folder that was dropped, with
    // their paths from there (its music may be in another folder than the data file: gmr_prep.py
    // looks for it in all of it, in the .apk that comes with some games too, and takes the rest only
    // from the data file's own)
    const pathOf = (x) => x.path || x.name;          // (what came out of a .zip has no path)
    const dir = pathOf(it).includes("/") ? pathOf(it).slice(0, pathOf(it).indexOf("/") + 1) : "";
    const mine = loose.filter((x) => x === it || ((plain.includes(x) || /\.apk$/i.test(x.name)) && pathOf(x).startsWith(dir) && (dir || !x.deep)));
    const parts = mine.map((x) => ({ name: pathOf(x).slice(dir.length), rom: x.rom }));
    // (the data file alone: many games also read files from their folder -- say so)
    const alone = !parts.some((x) => x.rom !== it.rom && !/\.(exe|dll)$/i.test(x.name));
    return { game: g, parts, name: it.name, stem, warn: alone ? t("gmAlone") : null,
             label: t(ui(g, "label"), stem, h.bytecode), shown: parts.length > 1 ? `${it.name} + ${parts.length - 1}` : it.name,
             items: loose, bases: [], langs: [], ignored: loose.filter((x) => !mine.includes(x)) };
  }
  for (const it of loose.filter((x) => gmArchive(g, x.name))) {
    // the data file(s) in it (an .apk's in assets/), the largest taken, as gmr_prep.py does
    const inside = await unzip(it.rom, (n) => names.has(n.split("/").pop().toLowerCase())).catch(() => null);
    if (!inside || !inside.length) continue;
    const apk = /\.apk$/i.test(it.name) && inside.filter((e) => e.name.startsWith("assets/"));
    const pool = apk && apk.length ? apk : inside;
    const data = pool.reduce((a, e) => (e.data.length > a.data.length ? e : a));
    const h = gmHead(data.data.buffer.slice(data.data.byteOffset, data.data.byteOffset + Math.min(data.data.length, 1 << 16)));
    if (!h) continue;
    const bad = head(h);
    if (bad) return bad;
    return { game: g, parts: [{ name: it.name, rom: it.rom }], name: it.name,
             label: t(ui(g, "label"), h.name || stemOf(it.name), h.bytecode), shown: `${it.from || it.name} › ${data.name}`,
             items: loose, bases: [], langs: [], ignored: loose.filter((x) => x !== it) };
  }
  if (loose.length === 1 && /\.exe$/i.test(loose[0].name)) return { error: "gmExe", items: loose, bases: [], langs: [], ignored: [] };
  return null;
}

// A Mega-CD disc among the chosen files (js/disc.js): its .cue with the files it names. Looked for
// first, as its files are too big to be read whole, which is how the other games are told.
// TIC-80 carts (tic80-retro-go-sd's tic_prep.py): a .tic, a .png cart (its "caRt" chunk),
// or a text project (.lua, .fnl, .moon), loose or in a .zip (taken out); several at once.
// -> a `current`, or null if none is one
function pngCart(buf) {
  const b = new Uint8Array(buf);
  if (b.length < 16 || b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return false;
  const v = new DataView(buf);
  for (let p = 8; p + 8 <= b.length;) {
    const n = v.getUint32(p), kind = String.fromCharCode(...b.subarray(p + 4, p + 8));
    if (kind === "caRt") return true;
    if (kind === "IEND") return false;
    p += 12 + n;
  }
  return false;
}
async function pickTic(g, loose) {
  const text = new RegExp(`\\.(${g.tic.text.join("|")})$`, "i");
  const isCart = (n, rom) => text.test(n) || /\.tic$/i.test(n) || (/\.png$/i.test(n) && pngCart(rom));
  const ab = (d) => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength);
  const carts = [], used = [];
  for (const it of loose) {
    if (isCart(it.name, it.rom)) { carts.push({ name: it.name, rom: it.rom }); used.push(it); continue; }
    if (!isZipName(it.name)) continue;
    const inside = await unzip(it.rom, (n) => /\.(tic|png|lua|fnl|moon)$/i.test(n) && !n.startsWith("__MACOSX/")).catch(() => []);
    const mine = inside.filter((e) => isCart(e.name, ab(e.data)));
    if (mine.length) { carts.push(...mine.map((e) => ({ name: e.name.split("/").pop(), rom: ab(e.data) }))); used.push(it); }
  }
  if (!carts.length) return null;
  const stem = carts.length === 1 ? stemOf(carts[0].name) : "carts";
  return { game: g, parts: carts, name: carts[0].name, stem,
           label: carts.length === 1 ? t(ui(g, "label"), carts[0].name) : t(ui(g, "labelMany"), carts.length),
           shown: carts.map((c) => c.name).join(", "), items: loose, bases: [], langs: [], ignored: loose.filter((x) => !used.includes(x)) };
}

async function pickDisc(g, files) {
  const d = await findDisc(files).catch(() => null);
  if (!d) return null;
  const none = { items: [], bases: [], langs: [], ignored: [] };
  if (d.error) return { ...none, error: d.error, errorArgs: d.args, maybe: d.maybe };
  // (or a .chd, made again: d.source is its name)
  return { ...none, game: g, found: d, name: d.source || `${d.stem}.cue`, stem: d.stem, labelArgs: [d.title || d.stem, d.tracks],
           shown: d.source || `${d.stem}.cue + ${new Set(d.files.map((f) => f.name)).size}`, ignored: d.others.map((name) => ({ name })) };
}

// An OpenBOR game (js/openbor.js): its .pak, not read whole either. One that was tried on the
// console is known by its table of names: the menu starts with what it was prepared with.
async function pickPack(g, files) {
  const p = await findPack(files);
  if (!p) return null;
  const none = { items: [], bases: [], langs: [], ignored: [] };
  if (p.error) return { ...none, error: p.error, errorArgs: p.args };
  const [title, how] = (p.id && g.known[p.id]) || [];
  // (the name the launcher shows, and the card takes: prepare.py's rule)
  const stem = title || stemOf(p.name).replace(/[\\/:*?"<>|\0-\x1f]/g, "_").slice(0, 60).replace(/^[ .]+|[ .]+$/g, "") || "game";
  return { ...none, game: g, parts: [{ name: p.name, rom: p.blob }], name: p.name, stem, opts: how && { [g.options[0].id]: how },
           labelArgs: [stem], shown: `${p.name} · ${(p.blob.size / 1e6).toFixed(1)} MB`, warn: title ? null : t("borUntried"),
           ignored: p.others.map((name) => ({ name })) };
}

// What was dropped: its files, and those of a folder (a disc, or a DOS game, is one). The folders
// are only there while the event lasts: they are noted before anything is waited for.
async function dropped(dt) {
  const files = [], folders = [], inside = [];
  for (const i of dt.items) {
    const e = i.kind === "file" && i.webkitGetAsEntry ? i.webkitGetAsEntry() : null, f = i.getAsFile();
    if (e && e.isDirectory) folders.push(e); else if (f) files.push(f);
  }
  // a folder's files, and those of its subfolders marked deep with their path from where
  // the drop starts (only a GameMaker game takes those: its included files keep their place)
  const walk = async (folder, deep) => {
    const reader = folder.createReader();            // (gives them by parts; what cannot be read is left out)
    for (let some; (some = await new Promise((ok) => reader.readEntries(ok, () => ok([])))).length;) {
      for (const e of some.filter((x) => !x.name.startsWith("."))) {
        if (e.isDirectory) { inside.push(e.fullPath.replace(/^\//, "")); await walk(e, true); continue; }
        const f = await new Promise((ok) => e.file(ok, () => ok(null)));
        if (f) { f.gwxPath = e.fullPath.replace(/^\//, ""); f.gwxDeep = deep; files.push(f); }
      }
    }
  };
  for (const folder of folders) await walk(folder, false);
  return [files, inside];
}

// An MS-DOS game (js/dos.js), for DosAT: `current` for what scan() found
function dosCurrent(g, d) {
  const none = { items: [], bases: [], langs: [], ignored: [] };
  if (d.bad.length) return { ...none, error: "dosLocked", errorArgs: [d.bad.slice(0, 5).join(", ")] };
  return { ...none, game: g, dos: d, dosOpts: defaults(d), name: d.name, labelArgs: [d.files.length],
           shown: `${d.name} · ${(d.size / 1e6).toFixed(1)} MB` };
}

function dosWarn(d) {
  const warn = [d.known ? t("dosKnown", d.known.name) + (d.known.core ? " " + t("dosNeeds", d.known.core) : "") : t("dosUntried")];
  if (d.known && d.known.cd && !d.cds.length) warn.push(t("dosNeedsCd"));
  if (d.installer) warn.push(t("dosInstaller"));
  if (d.windows) warn.push(t("dosWindows"));
  return warn.join("\n");
}

async function pick(fileList, folders = []) {
  const chosen = [...(fileList || [])];
  if (!chosen.length) return;
  if (opening) opening.abort();
  const mine = opening = new AbortController();
  reset();
  current = null;
  // A .7z: from here on, the .zip of what it has
  let files, bad, busy = false;
  try {
    ({ files, bad } = await unpacked(chosen, (p) => {
      if (opening !== mine) return;
      percent = Math.floor(100 * p);
      if (busy) status("opening7z"); else startBusy("opening7z", false);
      busy = true;
    }, mine.signal));
  } catch (err) {
    if (mine.signal.aborted) return;
    throw err;
  }
  if (opening !== mine) return;                    // (others were chosen meanwhile)
  try {
    if (!games.length) {                           // (a slow connection: they are still coming)
      if (busy) status("loadingFiles"); else startBusy("loadingFiles", false);
      busy = true;
      try { await loadGames(); } catch (err) { if (opening === mine) showError(err.message); return; }
      if (opening !== mine) return;
    }
    if (files.length) await tell(files, folders, () => opening === mine);
    if (bad.length && (!files.length || (current && current.error))) {
      current = { error: "cannotOpen", errorArgs: [bad[0]], items: [], bases: [], langs: [], ignored: [] };
      showPicked();
    }
  } finally {
    if (busy && opening === mine) endBusy();
  }
}

// Which game the files are: `current`. What the page knows goes first; an MS-DOS game that is
// none of it, or that has no port of its own, is for DosAT, and one that has may be for either.
async function tell(files, folders, wanted) {
  const g = games.find((x) => x.dos), d = g && await scan(files, folders, g.known).catch((e) => { console.warn(e); return null; });
  if (!wanted()) return;
  const dos = d && d.files ? dosCurrent(g, d) : null;
  current = null;
  // (a big one, its CD with it, is not read whole to see what else it could be)
  if (dos && d.real && (d.cds.length || d.size > 300e6) && !(d.known && d.known.port)) current = dos;
  else await tellPorts(files);
  if (!current || !wanted()) return;
  const c = current;
  if (dos && c !== dos) {
    const own = c.game && g.own.includes(c.game.id);
    // (Heretic and Hexen carry a WAD that looks like Doom's)
    if (own && !(d.known && d.known.port !== c.game.id)) { if (d.real && dos.game) c.ways = dos.ways = [c, dos]; }
    else if (own || (c.error && d.real)) current = dos;
    else if (c.error && dos.game) c.dosPick = dos;
  } else if (d && !dos && ["unknown", "unknownMany", "mcdNot"].includes(c.error)) Object.assign(c, { error: d.disk ? "dosDisk" : "dosCd", errorArgs: null });
  showPicked();
  if (current.game) preload(current.game);
}

async function tellPorts(files) {
  const cd = games.find((x) => x.disc);
  const cdPick = cd && await pickDisc(cd, files);
  if (cdPick && !cdPick.maybe) { current = cdPick; return; }
  const bor = games.find((x) => x.pak);
  const borPick = bor && await pickPack(bor, files);
  if (borPick) { current = borPick; return; }
  if (!(window.crypto && crypto.subtle)) { $("unknown").textContent = t("noCrypto"); $("unknown").hidden = false; return; }
  // A game made of several files (Another World's DOS folder): chosen together, or in a .zip
  const all = await Promise.all(files.map(async (f) => ({ name: f.name, from: f.gwxFrom || f.name, path: f.gwxPath || f.name, deep: !!f.gwxDeep, rom: await f.arrayBuffer() })));
  let loose = all.filter((x) => !x.deep);
  // A .zip inside the .zip (a download that wraps the game's own zip: tyrian21.zip, VVVVVV's
  // data.zip...): taken out beside it, one level down.
  const ab = (d) => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength);
  loose = (await Promise.all(loose.map(async (it) => {
    if (!isZipName(it.name)) return [it];
    const inner = await unzip(it.rom, (n) => isZipName(n)).catch(() => []);
    return [it, ...inner.map((e) => ({ name: e.name.split("/").pop(), rom: ab(e.data) }))];
  }))).flat();
  // A one-file game in a .zip: a cartridge ROM (as ROM sets keep them: "EarthBound (USA).zip"),
  // Doom's .wad (a zip of the game's folder, or of a disk: DOOM.WAD beside DOOM.EXE and the
  // saves) or a Neo Geo dump (.gno). Taken out, so it is told like a loose one. (A .zip with
  // no such file is left as it is, for the games that take a .zip or a folder: Another
  // World's, Wolfenstein's, VVVVVV's data.zip...)
  const romIn = (n) => /\.(sfc|smc|wad|gno)$/i.test(n);
  loose = (await Promise.all(loose.map(async (it) => {
    if (!isZipName(it.name)) return [it];
    let has = false;
    await unzip(it.rom, (n) => { if (romIn(n)) has = true; return false; }).catch(() => {});
    if (!has) return [it];
    const roms = await unzip(it.rom, (n) => romIn(n)).catch(() => []);
    return roms.length ? roms.map((e) => ({ name: e.name.split("/").pop(), rom: ab(e.data) })) : [it];
  }))).flat();
  const gm = games.find((x) => x.gm);
  const gmPick = gm && await pickGm(gm, [...loose, ...all.filter((x) => x.deep)]);
  if (gmPick) {
    current = gmPick;
    return;
  }
  // A game whose packer takes a .zip as it is (VVVVVV's data.zip): told by the names in it
  for (const g of games.filter((x) => x.zip)) {
    for (const it of loose.filter((x) => isZipName(x.name))) {
      const names = new Set();
      await unzip(it.rom, (n) => { names.add(n.toLowerCase()); return false; }).catch(() => {});
      const has = g.zip.needs.filter((n) => names.has(n));
      if (has.length === g.zip.needs.length) {
        current = { game: g, parts: [{ name: g.zip.as, rom: it.rom }], name: it.name, label: t(ui(g, "label")),
                    shown: it.name, items: loose, bases: [], langs: [], ignored: loose.filter((x) => x !== it) };
        return;
      }
      if (has.length) {
        current = { error: ui(g, "needs"), items: loose, bases: [], langs: [], ignored: [] };
        return;
      }
    }
  }
  let folderError = null;
  for (const g of games.filter((x) => x.folder)) {
    const re = new RegExp(g.folder.takes, "i");
    // (inside: in a .zip, only the files of a folder of that name, e.g. Flashback's DATA)
    const inside = g.folder.inside && g.folder.inside.toUpperCase();
    const takesPath = (n) => { const p = n.split("/"); return re.test(p[p.length - 1]) && (!inside || (p[p.length - 2] || "").toUpperCase() === inside); };
    const takes = { test: (n) => re.test(n) };
    const needs = (g.folder.needsAny || [g.folder.needs]).map((n) => n.toUpperCase());
    const found = new Map();                         // (upper-case name -> file; one of each)
    let inZips = 0;                                  // (files of this game seen in a .zip without what it needs)
    for (const it of loose) {
      if (!isZipName(it.name)) {
        if (takes.test(it.name)) found.set(it.name.toUpperCase(), { name: it.name, rom: it.rom });
        continue;
      }
      // a .zip: its names first; only if it has what the game needs is it inflated, and only
      // what this game takes (a whole game's zip can be big)
      const names = [];
      await unzip(it.rom, (n) => { if (takesPath(n)) names.push(n.split("/").pop().toUpperCase()); return false; }).catch(() => {});
      if (!needs.some((n) => names.includes(n))) { inZips += names.length; continue; }
      // (a name twice: the one nearest the top, the game's own, not a copy in a subfolder such as
      // Prince of Persia's CRACK/PRINCE.EXE)
      const depth = new Map();
      for (const e of await unzip(it.rom, takesPath).catch(() => [])) {
        const base = e.name.split("/").pop(), key = base.toUpperCase(), d = e.name.split("/").length;
        if (depth.has(key) && depth.get(key) <= d) continue;
        depth.set(key, d);
        found.set(key, { name: base, rom: e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + e.data.byteLength) });
      }
    }
    if (needs.some((n) => found.has(n))) {
      const parts = [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
      current = { game: g, parts, name: g.name, label: t(ui(g, "label", "awLabel"), parts.length), items: loose, bases: [], langs: [], ignored: [] };
      return;
    }
    // some of a game's files, without the one it needs: said, unless another game takes them
    // (a "quiet" game's file types are common ones: Tyrian's .DAT, .SHP...)
    if ((found.size || inZips) && !g.folder.quiet) folderError = folderError || ui(g, "needs", "awNeeds");
  }
  if (folderError) {
    current = { error: folderError, items: loose, bases: [], langs: [], ignored: [] };
    return;
  }
  const tic = games.find((x) => x.tic);
  const ticPick = tic && await pickTic(tic, loose);
  if (ticPick) {
    current = ticPick;
    return;
  }
  const items = await Promise.all(loose.map(async (it) => ({ ...it, sha1: await sha1(stripHeader(it.rom)) })));
  // what each file is: a game's base ROM, or one of its languages
  const bases = [], langs = [], ignored = [];
  let wadError = null;
  for (const it of items) {
    const magic = magicOf(it.rom);
    const wg = games.find((x) => x.magic && hasMagic(x, it.rom));
    const g = games.find((x) => !isFileGame(x) && it.sha1 in x.sha1);
    const lg = games.find((x) => x.languages && it.sha1 in x.languages.sha1);
    if (wg) {
      // (an IWAD's SHA-1 is of the whole file: no copier header there)
      it.sha1 = await sha1(it.rom);
      const c = classifyWad(wg, it.rom, it.sha1);
      if (c.error) { wadError = wadError || c.error; ignored.push(it); } else bases.push({ ...it, game: wg, ...c });
    } else if (magic === "PWAD") { wadError = wadError || "pwad"; ignored.push(it); }
    else if (games.some((x) => x.id === "neogeo") && (/\.neo$/i.test(it.name) || (isZipName(it.name) && await isNeoSet(it.rom)))) { wadError = wadError || "neoAsIs"; ignored.push(it); }
    else if (g) bases.push({ ...it, game: g });
    else if (lg) langs.push({ ...it, game: lg, code: lg.languages.sha1[it.sha1][0] });
    else ignored.push(it);
  }
  const ids = new Set([...bases, ...langs].map((x) => x.game.id));
  current = { items, bases, langs, ignored, game: null };
  if (ids.size > 1) current.error = "twoGames";
  else if (!bases.length && langs.length) current.error = "needsBase";
  else if (!bases.length) Object.assign(current, wadError || !cdPick ? { error: wadError || "unknown" } : cdPick);
  else {
    const base = bases[0];
    const seen = new Set();
    Object.assign(current, {
      game: base.game, rom: base.rom, sha1: base.sha1, name: base.name, label: base.label, warn: base.warn,
      langs: langs.filter((l) => !seen.has(l.code) && seen.add(l.code)),   // (one ROM per language)
    });
  }
}

// Start Python (and the game's libraries) while the user looks at the page or adds
// languages: by the time the button is pressed, the slow part is usually done.
// A worker only goes through sw.js (and so gets Pyodide kept for offline use) if the page
// was already under it when the worker was made: on a first visit, wait for that briefly.
let swReady = Promise.resolve();
async function getWorker() {
  if (!worker) {
    await swReady;
    if (!worker) worker = new Worker("worker.js");   // (relative to the page)
  }
  return worker;
}
async function preload(game) {
  if (game.dos) return;
  const procs = (game.steps || []).filter((s) => s.processor).map((s) => `games/${game.id}/${s.processor}`);
  if (procs.length) { (await getWorker()).postMessage({ type: "preload", python: false, wasm: procs }); return; }
  const wasmOnly = game.steps && game.steps.every((s) => s.wasm);
  // (a packer's own programs, as WebAssembly: compiled while Python starts)
  const tools = (game.steps || []).flatMap((s) => (s.tools || []).map((x) => `games/${game.id}/${game.cwd ? game.cwd + "/" : ""}${x}`));
  (await getWorker()).postMessage({ type: "preload", packages: game.packages, python: !wasmOnly,
    wasm: wasmOnly ? game.steps.map((s) => `games/${game.id}/${s.wasm}`) : tools });
}

function showPicked() {
  const c = current;
  ["unknown", "picked", "dosBtn", "dosLink"].forEach((id) => { $(id).hidden = true; });
  if (c.error) {
    let msg;
    if (c.errorArgs) msg = t(c.error, ...c.errorArgs);
    else if (c.error === "twoGames") msg = t("twoGames");
    else if (c.error === "needsBase") {
      const g = c.langs[0].game;
      msg = t("needsBase", g.name, Object.values(g.sha1).join(", "));
    } else if (["pwad", "notDoom", "neoAsIs", "gmExe", "dosDisk", "dosCd"].includes(c.error) || /Needs$/.test(c.error)) {
      msg = t(c.error);
    } else if (c.items.length === 1 && isZipName(c.items[0].name)) {
      msg = t("unknownZip", c.items[0].from || c.items[0].name, games.flatMap((g) => isFileGame(g) ? [t(ui(g, "any"))] : Object.values(g.sha1)).join(", "));
    } else if (c.items.length === 1) {
      msg = t("unknown", c.items[0].sha1, games.flatMap((g) => isFileGame(g) ? [t(ui(g, "any"))] : Object.values(g.sha1)).join(", "));
    } else msg = t("unknownMany", c.items.map((i) => i.name).join(", "));
    $("unknown").textContent = msg;
    $("dosBtn").hidden = !c.dosPick;
    $("dosLink").hidden = !["dosDisk", "dosCd"].includes(c.error);
    $("unknown").hidden = false;
    return;
  }
  $("gameName").textContent = c.game.name;
  $("romLabel").textContent = c.labelArgs ? t(ui(c.game, "label"), ...c.labelArgs) : c.label || c.game.sha1[c.sha1];
  const warn = c.dos ? dosWarn(c.dos) : c.warn;
  $("romWarn").hidden = !warn;
  $("romWarn").textContent = warn || "";
  $("romFile").textContent = c.shown || (c.parts ? c.parts.map((p) => p.name).join(", ") : `${c.name} · SHA-1 ${c.sha1}`);
  renderLangs();
  renderCores();
  renderOptions();
  $("dosBox").hidden = !c.dos;
  if (c.dos) showDos($("dosBox"), c.dos, c.dosOpts, langsChanged);
  const extra = [...c.ignored, ...c.bases.slice(1)];
  $("ignored").hidden = !extra.length;
  $("ignored").textContent = extra.length ? t("ignored", extra.map((i) => i.name).join(", ")) : "";
  $("goBtn").textContent = t(ui(c.game, "button", "generate"));
  const own = c.game.page;
  $("ownLink").hidden = !own;
  if (own) { $("ownLink").href = own.url; $("ownLink").textContent = t("ownPageBtn", own.by); }
  if (!lastDone) { $("goBtn").hidden = false; $("goBtn").disabled = !!lastStatus; }
  $("picked").hidden = false;
}

// A game that can go with its own port or with DosAT, the PC core: which one
function renderCores() {
  const c = current, box = $("coreBox");
  box.hidden = !c.ways;
  if (!c.ways) return;
  box.innerHTML = `<label><span>${t("coreChoice")}</span> <select>` + c.ways.map((w, i) => `<option value="${i}"${w === c ? " selected" : ""}>${w.dos ? t("wayDos", "DosAT") : t("wayOwn", w.game.name)}</option>`).join("") + "</select></label>";
  box.querySelector("select").addEventListener("change", (e) => {
    current = c.ways[e.target.value];
    langsChanged();
    showPicked();
    preload(current.game);
  });
}

// A game's options (the music of Wolf3D's and VVVVVV's packs): one menu each, its choices
// being the arguments the packer is given.
function renderOptions() {
  const c = current, opts = (c && c.game && c.game.options) || [];
  $("optBox").hidden = !opts.length;
  c.opts = c.opts || Object.fromEntries(opts.map((o) => [o.id, o.default]));
  $("optBox").innerHTML = opts.map((o) =>
    `<label><span>${t(o.label)}</span> <select data-o="${o.id}">` +
    o.choices.map((ch) => `<option value="${ch.id}"${c.opts[o.id] === ch.id ? " selected" : ""}>${t(ch.text || o.label + "_" + ch.id)}</option>`).join("") +
    "</select></label>").join("");
  $("optBox").querySelectorAll("select").forEach((sel) => sel.addEventListener("change", () => {
    c.opts[sel.dataset.o] = sel.value;
    langsChanged();                                // (another choice: another file)
  }));
}
const optionArgs = (c) => ((c.game && c.game.options) || []).flatMap((o) =>
  (o.choices.find((ch) => ch.id === c.opts[o.id]) || o.choices.find((ch) => ch.id === o.default)).args);

// The second box: only for a game with languages (Zelda 3), once its base ROM is in.
function renderLangs() {
  const c = current;
  const on = !!(c && c.game && c.game.languages);
  $("langBox").hidden = !on;
  if (!on) return;
  $("langList").innerHTML = c.langs.map((l, i) =>
    `<li><span>${langName(l.code)} <span class="muted">· ${l.name}</span></span>` +
    `<button data-i="${i}">${t("remove")}</button></li>`).join("");
  $("langList").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
    c.langs.splice(Number(b.dataset.i), 1);
    langsChanged();
  }));
  $("langBad").hidden = !(c.langBad && c.langBad.length);
  if (c.langBad && c.langBad.length) $("langBad").textContent = t("langBad", c.langBad.join(", "));
}

async function addLangs(fileList) {
  const c = current;
  if (!c || !c.game || !c.game.languages) return;
  c.langBad = [];
  const table = c.game.languages.sha1;
  const add = (name, rom, h) => {
    const code = table[h][0];
    const at = c.langs.findIndex((l) => l.code === code);
    const item = { name, rom, sha1: h, code };
    if (at >= 0) c.langs[at] = item; else c.langs.push(item);   // (one ROM per language)
    added++;
  };
  let added = 0;
  // A translated ROM is taken by its SHA-1; a patch is applied to the base ROM, without and
  // with a 512-byte copier header (patches are made for either), and taken if the result is.
  const tryRom = async (name, data) => {
    const rom = data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    const h = await sha1(stripHeader(rom));
    if (table[h]) add(name, rom, h); else c.langBad.push(`${name} (SHA-1 ${h})`);
  };
  const tryPatch = async (name, data) => {
    const bare = new Uint8Array(stripHeader(c.rom));
    const headered = new Uint8Array(bare.length + 0x200);
    headered.set(bare, 0x200);
    let last = null;
    for (const base of [bare, headered]) {
      let out;
      try { out = applyPatch(name, data, base); } catch (e) { last = last || t("cantPatch", e.message); continue; }
      const rom = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
      const h = await sha1(stripHeader(rom));
      if (table[h]) { add(name, rom, h); return; }
      last = t("patched", h);
    }
    c.langBad.push(`${name} (${last})`);
  };
  const { files, bad } = await unpacked([...(fileList || [])], () => {}, new AbortController().signal);
  for (const n of bad) c.langBad.push(t("cannotOpen", n));
  for (const f of files) {
    const data = await f.arrayBuffer(), called = f.gwxFrom || f.name;
    try {
      if (isZipName(f.name)) {
        const inside = (await unzip(data)).filter((e) => isPatchName(e.name) || /\.(sfc|smc)$/i.test(e.name));
        if (!inside.length) { c.langBad.push(`${called} (${t("noPatch")})`); continue; }
        const before = added, bad = c.langBad.length;
        for (const e of inside) {
          const n = `${called} › ${e.name.split("/").pop()}`;
          if (isPatchName(e.name)) await tryPatch(n, e.data); else await tryRom(n, e.data);
        }
        // (a zip often has one patch per kind of base ROM: one that works is enough)
        if (added > before) c.langBad.length = bad;
      } else if (isPatchName(f.name)) await tryPatch(f.name, new Uint8Array(data));
      else await tryRom(f.name, data);
    } catch (e) {
      c.langBad.push(`${called} (${e.message})`);
    }
  }
  langsChanged();
}

// A different set of languages makes a different file: the last one is no longer it.
function langsChanged() {
  if (lastDone) { $("done").hidden = true; lastDone = null; }
  $("failed").hidden = true; lastError = null;
  if (!lastStatus) { $("goBtn").hidden = false; $("goBtn").disabled = false; }
  renderLangs();
}

// The extractor's output: the last lines only (whd_gen prints thousands).
const LOG_MAX = 2000;
let logLines = [];
function addLog(text) {
  logLines.push(...text.split("\n"));
  if (logLines.length > LOG_MAX) logLines = logLines.slice(-LOG_MAX);
  $("log").textContent = logLines.join("\n");
}

function status(key) {
  lastStatus = key;
  // (a WAD is converted, not extracted)
  // (a file is converted, not extracted: the game names its own texts)
  const g = current && current.game;
  $("busyText").textContent = t(key === "extracting" ? ui(g, "working", key) : key === "reading" ? ui(g, "reading", key) : key, percent);
}

// The box with what is being done and for how long (firstTime: and that the first time takes more)
function startBusy(key, firstTime) {
  const t0 = Date.now();
  $("busy").hidden = false;
  $("firstTime").hidden = !firstTime;
  $("busyTime").textContent = "";
  clearInterval(timer);
  timer = setInterval(() => { $("busyTime").textContent = `${Math.round((Date.now() - t0) / 1000)} s`; }, 500);
  status(key);
  stayAwake(true);
}
function endBusy() {
  clearInterval(timer);
  $("busy").hidden = true;
  lastStatus = null;
  $("goBtn").disabled = false;
  stayAwake(false);
}

// A phone soon puts its screen out, and the page sleeps with it: not while there is work.
// (The lock is lost each time the page is out of sight, and asked for again on coming back.)
let awake = null;
function stayAwake(on) {
  if (awake) awake.then((lock) => lock && lock.release()).catch(() => {});
  awake = on && navigator.wakeLock ? navigator.wakeLock.request("screen").catch(() => null) : null;
}
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("busy").hidden) stayAwake(true); });

function showError(msg) {
  lastError = msg;
  $("failed").textContent = t("failed", msg);
  $("failed").hidden = false;
}

function showDone(d) {
  lastDone = d;
  const g = d.game;
  const a = $("dlLink");
  a.href = d.url;
  a.download = d.name;
  a.textContent = t("download", d.name);
  const also = g.also.map((p) => `<code>${p}</code>`).join(", ");
  const extra = g.extra_files ? Object.values(g.extra_files)[0] : "";
  const name = d.name.replace(/[&<]/g, (c) => `&#${c.charCodeAt(0)};`), stem = stemOf(name);
  const steps = [t(ui(g, "copyStep", "stepCopy"), name, sdPath(g, stem)),
    t(ui(g, "coreStep", "stepAlso"), also, g.port + "/releases", extra)];
  if (d.langs) steps.push(t("stepLang"));
  if (!d.fromChd) steps.push(t(ui(g, "romStep", "stepRom"), stem));     // (a .chd made again: its saves already have its name)
  $("steps").innerHTML = steps.map((s) => `<li>${s}</li>`).join("");
  // (some of what was chosen could not be made: which, and why, as the tool said)
  const note = $("doneNote");
  note.hidden = !d.note;
  note.textContent = d.note ? t(d.noteKey || "someFailed", d.note.replace(/(^|\n)[^\n:]*\//g, "$1")) : "";
  $("done").hidden = false;
  $("goBtn").hidden = true;                       // (done: the download is the next step)
}

async function generate() {
  if (!current || !current.game) return;
  const { game, rom, langs = [], parts } = current;
  // (the options are part of the page's state while it runs)
  $("optBox").querySelectorAll("select").forEach((x) => { x.disabled = true; });
  $("goBtn").disabled = true;
  ["done", "failed"].forEach((id) => { $(id).hidden = true; });
  lastError = lastDone = null;
  $("logBox").hidden = !!(game.disc || game.dos);                // (a disc's .chd needs no extractor,)
  startBusy("reading", !(game.disc || game.dos));                // (and no Python)

  const finish = () => {
    endBusy();
    $("optBox").querySelectorAll("select").forEach((x) => { x.disabled = false; });
  };
  if (game.dos) { await generateDos(finish); return; }
  if (game.disc) { await generateDisc(finish); return; }
  await getWorker();
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === "status") status(m.key);
    else if (m.type === "log") addLog(m.text);
    else if (m.type === "done") {
      finish();
      const url = URL.createObjectURL(new Blob([m.data], { type: "application/octet-stream" }));
      showDone({ game, name: m.name, url, langs: langs.length, note: m.note, noteKey: m.noteKey });
      // (a big game leaves its files in the worker's memory: let go with it)
      if (game.pak) { worker.terminate(); worker = null; }
    } else if (m.type === "error") {
      finish();
      addLog("\n" + m.detail);
      // (whd_gen refusing a WAD: say it is the converter's limit, not the page's)
      showError(m.key ? t(m.key, ...(m.args || [])) : /^whd_gen: /.test(m.message) ? t("doomUnsupported", m.message.slice(9)) : m.message);
      worker.terminate(); worker = null;          // a fresh Python for the next try
    }
  };
  worker.onerror = (e) => { finish(); showError(e.message || "worker error"); worker = null; };
  const copy = rom ? rom.slice(0) : null;          // (the originals stay for another try)
  const lcopies = langs.map((l) => ({ code: l.code, rom: l.rom.slice(0) }));
  const pcopies = (parts || []).map((p) => ({ name: p.name, data: p.rom instanceof Blob ? p.rom : p.rom.slice(0) }));
  worker.postMessage({ type: "run", gid: game.id, rom: copy, langs: lcopies, parts: pcopies, stem: current.stem || stemOf(current.name),
    args: optionArgs(current) },
    [...(copy ? [copy] : []), ...lcopies.map((l) => l.rom), ...pcopies.map((p) => p.data).filter((d) => !(d instanceof Blob))]);
}

// A disc's .chd: made by workers of its own (js/disc.js), without Python. Minutes of work and
// hundreds of MB: it is stopped and let go when something else is chosen.
async function generateDisc(finish) {
  const { game, found } = current, stop = new AbortController(), mine = { stop, url: null };
  disc = mine;
  percent = 0;
  try {
    const chd = await makeChd(found, (p) => {
      if (disc !== mine) return;
      percent = Math.floor(100 * p);
      status("extracting");
    }, stop.signal);
    mine.url = URL.createObjectURL(chd);
    finish();
    showDone({ game, name: game.output.replace("{stem}", found.stem), url: mine.url, fromChd: !!found.source });
  } catch (err) {
    if (stop.signal.aborted) return;
    finish();
    showError(String((err && err.message) || err));
  }
}
// An MS-DOS game's .zip, made here: its files are not read into memory
async function generateDos(finish) {
  const { game, dos, dosOpts } = current, stop = new AbortController(), mine = { stop, url: null };
  dropDisc();
  disc = mine;
  percent = 0;
  const form = (off) => $("dosBox").querySelectorAll("input, select").forEach((x) => { x.disabled = off; });
  $("coreBox").querySelectorAll("select").forEach((x) => { x.disabled = true; });
  form(true);
  try {
    const zip = await makeZip(dos, dosOpts, (p) => {
      if (disc !== mine || Math.floor(100 * p) === percent) return;
      percent = Math.floor(100 * p);
      status("extracting");
    }, stop.signal);
    mine.url = URL.createObjectURL(zip);
    finish();
    showDone({ game, name: `${cardName(dosOpts)}.zip`, url: mine.url });
  } catch (err) {
    if (stop.signal.aborted) return;
    finish();
    showError(/damaged/.test(err.message) ? t("dosDamaged", err.message.split(":")[0]) : String(err.message || err));
  } finally {
    if (disc === mine) { form(false); $("coreBox").querySelectorAll("select").forEach((x) => { x.disabled = false; }); }
  }
}
function dropDisc() {
  if (!disc) return;
  clearInterval(timer);
  disc.stop.abort();
  if (disc.url) URL.revokeObjectURL(disc.url);
  disc = null;
}

// Offline use: on the first visit everything the page can need is fetched once, through
// sw.js, which keeps it -- every game's files and programs, Python and the libraries the
// games use -- with a bar while it goes. Later visits fetch only what is missing (a new
// game, a new Python); a file already kept is refreshed by sw.js when it is used online.
const PYODIDE_CORE = ["pyodide.js", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];
async function offlineList() {
  const urls = [];
  for (const m of games) {
    const base = `games/${m.id}/`, cwd = m.cwd ? m.cwd + "/" : "";
    urls.push(base + "game.json", ...m.files.map((f) => base + f));
    for (const s of m.steps || []) {
      if (s.wasm || s.processor) urls.push(base + (s.wasm || s.processor));
      for (const t of s.tools || []) urls.push(base + cwd + t);
    }
  }
  urls.push(...PYODIDE_CORE.map((f) => "pyodide/" + f));
  // the libraries the games ask for, with what they need (pyodide-lock.json)
  const lock = (await (await fetch("pyodide/pyodide-lock.json")).json()).packages;
  const want = new Set(), todo = games.flatMap((m) => m.packages || []).map((n) => n.toLowerCase());
  while (todo.length) {
    const n = todo.pop();
    if (want.has(n) || !lock[n]) continue;
    want.add(n);
    todo.push(...(lock[n].depends || []).map((d) => d.toLowerCase()));
  }
  for (const n of want) urls.push("pyodide/" + lock[n].file_name);
  return [...new Set(urls)].map((u) => new URL(encodeURI(u), location.href).href);
}

async function saveOffline() {
  if (!("serviceWorker" in navigator) || !("caches" in window)) return;
  await swReady;
  if (!navigator.serviceWorker.controller) return;     // (not under sw.js yet: next visit)
  let missing;
  try {
    const all = await offlineList();
    missing = [];
    for (const u of all) if (!(await caches.match(u))) missing.push(u);
  } catch { return; }
  if (!missing.length) return;
  const box = $("offline"), bar = $("offlineBar"), text = $("offlineText");
  let done = 0, bytes = 0, failed = 0;
  const show = () => {
    bar.max = missing.length;
    bar.value = done;
    text.textContent = t("offlineSaving", (bytes / 1e6).toFixed(1), done, missing.length);
  };
  box.hidden = false;
  show();
  const queue = [...missing];
  const one = async () => {
    for (let u; (u = queue.shift()); ) {
      try {
        const res = await fetch(u);
        if (!res.ok) throw new Error(res.status);
        const r = res.body.getReader();
        for (let c; !(c = await r.read()).done; ) { bytes += c.value.length; show(); }
      } catch { failed++; }
      done++;
      show();
    }
  };
  await Promise.all([one(), one(), one(), one()]);
  text.textContent = failed ? t("offlineIncomplete", failed) : t("offlineReady");
  if (!failed) setTimeout(() => { box.hidden = true; }, 6000);
}

// The manifests: fetched once, and again on the next choice of files if they could not be.
let loading = null;
function loadGames() {
  loading = loading || (async () => {
    const ids = await (await fetch("games/index.json", { cache: "no-cache" })).json();
    games = await Promise.all(ids.map(async (id) => (await fetch(`games/${id}/game.json`, { cache: "no-cache" })).json()));
    renderGames();
  })().catch((err) => { loading = null; throw err; });
  return loading;
}

async function main() {
  // (the page answers from the start: files chosen before the games are here wait for them, in pick)
  sweep();
  listen();
  await loadGames();
  // offline support (sw.js): best effort, the page works without it
  if ("serviceWorker" in navigator) {
    swReady = navigator.serviceWorker.register("sw.js").then(() => {
      if (navigator.serviceWorker.controller) return;
      return new Promise((ok) => {
        navigator.serviceWorker.addEventListener("controllerchange", ok, { once: true });
        setTimeout(ok, 3000);                        // (never wait long for it)
      });
    }).catch(() => {});
  }
  saveOffline();
}

function listen() {
  const sel = $("lang");
  for (const [code, label] of Object.entries(LANGS)) sel.add(new Option(label, code));
  sel.addEventListener("change", () => { saveLang(sel.value); useLang(sel.value); });
  useLang(initialLang());
  const drop = $("drop"), file = $("file");
  drop.addEventListener("click", () => file.click());
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } });
  file.addEventListener("change", () => { pick(file.files); file.value = ""; });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", async (e) => { e.preventDefault(); drop.classList.remove("over"); pick(...await dropped(e.dataTransfer)); });
  $("goBtn").addEventListener("click", generate);
  // (a folder, chosen instead of dropped: where the browser can)
  const dir = $("folder");
  $("folderBtn").hidden = !("webkitdirectory" in dir) || /Android|iPhone|iPad/.test(navigator.userAgent);
  $("folderBtn").addEventListener("click", () => dir.click());
  dir.addEventListener("change", () => {
    const files = [...dir.files].filter((f) => !f.webkitRelativePath.split("/").some((p) => p.startsWith(".")));
    for (const f of files) { f.gwxPath = f.webkitRelativePath; f.gwxDeep = f.gwxPath.split("/").length > 2; }
    pick(files);
    dir.value = "";
  });
  $("dosBtn").addEventListener("click", () => { if (!current || !current.dosPick) return; current = current.dosPick; showPicked(); });
  const ld = $("langDrop"), lf = $("langFile");
  ld.addEventListener("click", () => lf.click());
  ld.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); lf.click(); } });
  lf.addEventListener("change", () => { addLangs(lf.files); lf.value = ""; });
  ld.addEventListener("dragover", (e) => { e.preventDefault(); ld.classList.add("over"); });
  ld.addEventListener("dragleave", () => ld.classList.remove("over"));
  ld.addEventListener("drop", (e) => { e.preventDefault(); ld.classList.remove("over"); addLangs(e.dataTransfer.files); });
}

main();
