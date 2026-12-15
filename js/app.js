/* The page: pick a ROM (plus, for Zelda 3, translated ROMs) or a Doom IWAD, tell the game by
 * its SHA-1 (an IWAD by its header), run its extractor (worker.js) and hand back the file with
 * where it goes on the SD card. Games come from games/index.json and each
 * games/<id>/game.json (written by tools/vendor.py). */

import { LANGS, initialLang, saveLang, setLang as setI18n, t, applyTexts } from "./i18n.js";
import { applyPatch, unzip, isPatchName, isZipName, crc32 } from "./patch.js";
import "../zipw.js";                                  // (makeZip: several BIOS in one .zip)

// Zelda 3's languages, named in the page's language ("fr-c" -> zl_frc).
const langName = (code) => t("zl_" + code.replace("-", ""));

const $ = (id) => document.getElementById(id);
let games = [];            // the manifests
let current = null;        // {game, rom, sha1, name, langs: [{code, rom, name}], ignored: [names]}
let lastStatus = null, lastError = null, lastDone = null;
let worker = null, timer = null;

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
// A BIOS (Mega-CD's), by the core's own rules (tools/megacd_bios.py): 128 KB with "SEGA" at
// 0x100 is a BIOS; known if its CRC32 is in the core's list, tested if its SHA-1 is one of
// ours; any other is taken with a warning, as the core does. Its region (for the name the
// core looks for) is the header's, at 0x1F0: a letter, or on some a hex digit of flags.
// -> {region, known, tested} or null
const ascii = (buf, at, n) => String.fromCharCode(...new Uint8Array(buf.slice(at, at + n)));
function biosOf(g, buf, h) {
  const b = g.bios;
  if (buf.byteLength !== b.size || ascii(buf, 0x100, b.header.length) !== b.header) return null;
  const f = ascii(buf, 0x1f0, 3).toUpperCase();
  let region = b.tested[h] || [...f].find((c) => c in b.regions);
  if (!region && /^[0-9A-F]/.test(f)) { const v = parseInt(f[0], 16); region = v & 4 ? "U" : v & 8 ? "E" : v & 1 ? "J" : null; }
  const crc = crc32(new Uint8Array(buf)).toString(16).padStart(8, "0");
  return { region: region || "U", tested: !!b.tested[h], known: b.crc32.includes(crc), crc };
}
const biosGame = () => games.find((x) => x.bios);

// A game that converts a file (Doom's IWAD, Neo Geo's .gno) is told by its first bytes.
const isFileGame = (g) => !!(g.magic || g.folder || g.zip || g.gm);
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
    return `<tr><td>${g.name}<br><span class="muted">${t("via", `<a href="${g.port}">${port}</a>`, g.core_commit.slice(0, 7))}</span>${own}</td>` +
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
  ["picked", "unknown", "busy", "done", "failed"].forEach((id) => { $(id).hidden = true; });
  lastError = lastDone = lastStatus = null;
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

async function pick(fileList) {
  const files = [...(fileList || [])];
  if (!files.length) return;
  reset();
  current = null;
  if (!(window.crypto && crypto.subtle)) { $("unknown").textContent = t("noCrypto"); $("unknown").hidden = false; return; }
  // A game made of several files (Another World's DOS folder): chosen together, or in a .zip
  let loose = await Promise.all(files.map(async (f) => ({ name: f.name, rom: await f.arrayBuffer() })));
  // A .zip inside the .zip (a download that wraps the game's own zip: tyrian21.zip, VVVVVV's
  // data.zip...): taken out beside it, one level down.
  const ab = (d) => d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength);
  loose = (await Promise.all(loose.map(async (it) => {
    if (!isZipName(it.name)) return [it];
    const inner = await unzip(it.rom, (n) => isZipName(n)).catch(() => []);
    return [it, ...inner.map((e) => ({ name: e.name.split("/").pop(), rom: ab(e.data) }))];
  }))).flat();
  // BIOS in a .zip (one, or the three regions): only its entries of a BIOS's size are
  // inflated, and the .zip is replaced by them only if one of them is a BIOS.
  const bg = biosGame();
  if (bg) {
    loose = (await Promise.all(loose.map(async (it) => {
      if (!isZipName(it.name)) return [it];
      const found = [];
      for (const e of await unzip(it.rom, (n, size) => size === bg.bios.size).catch(() => [])) {
        const rom = ab(e.data);
        if (biosOf(bg, rom, await sha1(rom))) found.push({ name: e.name.split("/").pop(), rom });
      }
      return found.length ? found : [it];
    }))).flat();
  }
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
  // A GameMaker Studio game (gmrunner): its download as it is (.zip, .apk, a self-extracting
  // .exe), told by a data.win (game.droid...) in it, or its data.win chosen with the folder's
  // other files. The converter (gmr_prep.py) takes it from there; a .7z it cannot open here.
  const gm = games.find((x) => x.gm);
  if (gm) {
    const gmNames = gm.gm.names, base = (n) => n.split("/").pop().toLowerCase();
    const isArchive = (n) => gm.gm.archives.some((e) => n.toLowerCase().endsWith(e));
    for (const it of loose.filter((x) => isArchive(x.name))) {
      let has = false;
      await unzip(it.rom, (n) => { if (gmNames.includes(base(n))) has = true; return false; }).catch(() => {});
      if (has) {
        current = { game: gm, parts: [{ name: it.name, rom: it.rom }], name: it.name, label: t(ui(gm, "label"), it.name),
                    shown: it.name, items: loose, bases: [], langs: [], ignored: loose.filter((x) => x !== it) };
        showPicked();
        preload(gm);
        return;
      }
    }
    const data = loose.find((x) => gmNames.includes(x.name.toLowerCase()));
    if (data) {
      const parts = loose.filter((x) => !isZipName(x.name)).map((x) => ({ name: x.name, rom: x.rom }));
      current = { game: gm, parts, name: data.name, label: t(ui(gm, "label"), data.name), items: loose, bases: [], langs: [], ignored: [] };
      showPicked();
      preload(gm);
      return;
    }
    if (loose.some((x) => /\.7z$/i.test(x.name))) {
      current = { error: "gm7z", items: loose, bases: [], langs: [], ignored: [] };
      showPicked();
      return;
    }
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
        showPicked();
        preload(g);
        return;
      }
      if (has.length) {
        current = { error: ui(g, "needs"), items: loose, bases: [], langs: [], ignored: [] };
        showPicked();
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
      showPicked();
      preload(g);
      return;
    }
    // some of a game's files, without the one it needs: said, unless another game takes them
    // (a "quiet" game's file types are common ones: Tyrian's .DAT, .SHP...)
    if ((found.size || inZips) && !g.folder.quiet) folderError = folderError || ui(g, "needs", "awNeeds");
  }
  if (folderError) {
    current = { error: folderError, items: loose, bases: [], langs: [], ignored: [] };
    showPicked();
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
    else if (bg && biosOf(bg, it.rom, it.sha1)) bases.push({ ...it, game: bg });
    else if (lg) langs.push({ ...it, game: lg, code: lg.languages.sha1[it.sha1][0] });
    else ignored.push(it);
  }
  const ids = new Set([...bases, ...langs].map((x) => x.game.id));
  current = { items, bases, langs, ignored, game: null };
  if (ids.size > 1) current.error = "twoGames";
  else if (!bases.length && langs.length) current.error = "needsBase";
  else if (!bases.length) current.error = wadError || "unknown";
  else if (bases[0].game.bios) {
    // BIOS: every one chosen, one per region; of two, a tested one, then a known one
    const g = bases[0].game, byRegion = new Map(), rank = (x) => 2 * x.tested + x.known;
    for (const it of bases) {
      const x = { ...it, ...biosOf(g, it.rom, it.sha1) }, was = byRegion.get(x.region);
      if (!was || rank(x) > rank(was)) byRegion.set(x.region, x);
    }
    const bios = [...byRegion.values()].sort((a, b) => "UEJ".indexOf(a.region) - "UEJ".indexOf(b.region));
    const what = (x) => x.tested ? "✔ " + g.sha1[x.sha1] : x.known ? t("biosKnown", ascii(x.rom, 0x120, 16).trim(), ascii(x.rom, 0x180, 14).trim())
                                                       : t("biosUnknown");
    const unknown = bios.filter((x) => !x.known && !x.tested);
    Object.assign(current, {
      game: g, bios, name: g.name, ignored, bases: [],
      dup: bases.filter((x) => !bios.some((y) => y.name === x.name && y.sha1 === x.sha1)),
      label: bios.length === 1 ? t("biosLabel", what(bios[0])) : t("biosLabelN", bios.length),
      warn: unknown.length ? t("biosWarn", unknown.map((x) => x.name).join(", ")) : null,
      shown: bios.map((x) => `${x.name} → ${g.bios.regions[x.region]} · ${what(x)}\nCRC32 ${x.crc} · SHA-1 ${x.sha1}` +
                              `${g.bios.md5[x.sha1] ? "\nMD5 " + g.bios.md5[x.sha1] : ""}`).join("\n\n"),
    });
  } else {
    const base = bases[0];
    const seen = new Set();
    Object.assign(current, {
      game: base.game, rom: base.rom, sha1: base.sha1, name: base.name, label: base.label, warn: base.warn,
      langs: langs.filter((l) => !seen.has(l.code) && seen.add(l.code)),   // (one ROM per language)
    });
  }
  showPicked();
  if (current.game) preload(current.game);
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
  if (game.bios) return;                           // (nothing to run: a BIOS is only renamed)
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
  $("unknown").hidden = $("picked").hidden = true;
  if (c.error) {
    let msg;
    if (c.error === "twoGames") msg = t("twoGames");
    else if (c.error === "needsBase") {
      const g = c.langs[0].game;
      msg = t("needsBase", g.name, Object.values(g.sha1).join(", "));
    } else if (["pwad", "notDoom", "neoAsIs", "gm7z"].includes(c.error) || /Needs$/.test(c.error)) {
      msg = t(c.error);
    } else if (c.items.length === 1 && isZipName(c.items[0].name)) {
      msg = t("unknownZip", c.items[0].name, games.flatMap((g) => isFileGame(g) || g.bios ? [t(ui(g, "any"))] : Object.values(g.sha1)).join(", "));
    } else if (c.items.length === 1) {
      msg = t("unknown", c.items[0].sha1, games.flatMap((g) => isFileGame(g) || g.bios ? [t(ui(g, "any"))] : Object.values(g.sha1)).join(", "));
    } else msg = t("unknownMany", c.items.map((i) => i.name).join(", "));
    $("unknown").textContent = msg;
    $("unknown").hidden = false;
    return;
  }
  $("gameName").textContent = c.game.name;
  $("romLabel").textContent = c.label || c.game.sha1[c.sha1];
  $("romWarn").hidden = !c.warn;
  $("romWarn").textContent = c.warn || "";
  $("romFile").style.whiteSpace = c.bios ? "pre-line" : "";
  $("romFile").textContent = c.shown || (c.parts ? c.parts.map((p) => p.name).join(", ") : `${c.name} · SHA-1 ${c.sha1}`);
  renderLangs();
  renderOptions();
  const extra = [...c.ignored, ...c.bases.slice(1)];
  $("ignored").hidden = !extra.length;
  $("ignored").textContent = extra.length ? t("ignored", extra.map((i) => i.name).join(", ")) : "";
  if (c.dup && c.dup.length) {                    // (a second BIOS of one region: one per region)
    $("ignored").hidden = false;
    $("ignored").textContent = [extra.length ? t("ignored", extra.map((i) => i.name).join(", ")) : "",
                                t("biosDup", c.dup.map((i) => i.name).join(", "))].filter(Boolean).join(" ");
  }
  $("goBtn").textContent = t(ui(c.game, "button", "generate"));
  const own = c.game.page;
  $("ownLink").hidden = !own;
  if (own) { $("ownLink").href = own.url; $("ownLink").textContent = t("ownPageBtn", own.by); }
  if (!lastDone) { $("goBtn").hidden = false; $("goBtn").disabled = !!lastStatus; }
  $("picked").hidden = false;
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
  for (const f of [...(fileList || [])]) {
    const data = await f.arrayBuffer();
    try {
      if (isZipName(f.name)) {
        const inside = (await unzip(data)).filter((e) => isPatchName(e.name) || /\.(sfc|smc)$/i.test(e.name));
        if (!inside.length) { c.langBad.push(`${f.name} (${t("noPatch")})`); continue; }
        const before = added, bad = c.langBad.length;
        for (const e of inside) {
          const n = `${f.name} › ${e.name.split("/").pop()}`;
          if (isPatchName(e.name)) await tryPatch(n, e.data); else await tryRom(n, e.data);
        }
        // (a zip often has one patch per kind of base ROM: one that works is enough)
        if (added > before) c.langBad.length = bad;
      } else if (isPatchName(f.name)) await tryPatch(f.name, new Uint8Array(data));
      else await tryRom(f.name, data);
    } catch (e) {
      c.langBad.push(`${f.name} (${e.message})`);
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
  $("busyText").textContent = t(key === "extracting" ? ui(g, "working", key) : key === "reading" ? ui(g, "reading", key) : key);
}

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
  if (g.bios) {                                   // (a BIOS: renamed, and where it goes)
    $("steps").innerHTML = [d.bios.length === 1 ? t("biosCopy", d.name, sdPath(g, d.bios[0].region).replace(/[^/]*$/, ""))
                                                : t("biosCopyZip", d.name, d.bios.map((x) => `<code>${sdPath(g, x.region)}</code>`).join(", ")),
      t("biosAll"), t("biosCore", also, g.port + "/releases")].map((s) => `<li>${s}</li>`).join("");
    $("done").hidden = false;
    $("goBtn").hidden = true;
    return;
  }
  const extra = g.extra_files ? Object.values(g.extra_files)[0] : "";
  // (a GameMaker game: a .zip with roms/gmr/NAME.gmr and NAME.keys, NAME being the pack's)
  const steps = [g.gm ? t(ui(g, "copyStep", "stepCopy"), d.name, sdPath(g, d.info.name), g.keys_path.replace("{stem}", d.info.name))
                      : t(ui(g, "copyStep", "stepCopy"), d.name, sdPath(g, stemOf(d.name))),
    t(ui(g, "coreStep", "stepAlso"), also, g.port + "/releases", extra)];
  for (const w of (d.info && d.info.warnings) || []) steps.push(t("gmWarning", w));
  if (d.langs) steps.push(t("stepLang"));
  steps.push(t(ui(g, "romStep", "stepRom")));
  $("steps").innerHTML = steps.map((s) => `<li>${s}</li>`).join("");
  $("done").hidden = false;
  $("goBtn").hidden = true;                       // (done: the download is the next step)
}

async function generate() {
  if (!current || !current.game) return;
  if (current.game.bios) {                        // (no worker: the file renamed, or a .zip of them)
    const g = current.game, bios = current.bios;
    const one = bios.length === 1, name = one ? g.bios.regions[bios[0].region] : g.bios.zip;
    const data = one ? bios[0].rom.slice(0)
                     : makeZip(bios.map((x) => ({ name: sdPath(g, x.region).slice(1), data: new Uint8Array(x.rom.slice(0)) })));
    const url = URL.createObjectURL(new Blob([data], { type: "application/octet-stream" }));
    showDone({ game: g, name, url, bios });
    return;
  }
  const { game, rom, langs = [], parts } = current;
  // (the options are part of the page's state while it runs)
  $("optBox").querySelectorAll("select").forEach((x) => { x.disabled = true; });
  $("goBtn").disabled = true;
  ["done", "failed"].forEach((id) => { $(id).hidden = true; });
  lastError = lastDone = null;
  $("busy").hidden = false;
  $("logBox").hidden = false;
  status("reading");
  const t0 = Date.now();
  clearInterval(timer);
  timer = setInterval(() => { $("busyTime").textContent = `${Math.round((Date.now() - t0) / 1000)} s`; }, 500);

  await getWorker();
  const finish = () => {
    clearInterval(timer); $("busy").hidden = true; lastStatus = null; $("goBtn").disabled = false;
    $("optBox").querySelectorAll("select").forEach((x) => { x.disabled = false; });
  };
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === "status") status(m.key);
    else if (m.type === "log") addLog(m.text);
    else if (m.type === "done") {
      finish();
      const url = URL.createObjectURL(new Blob([m.data], { type: "application/octet-stream" }));
      showDone({ game, name: m.name, url, langs: langs.length, info: m.info });
    } else if (m.type === "error") {
      finish();
      addLog("\n" + m.detail);
      // (whd_gen refusing a WAD: say it is the converter's limit, not the page's)
      showError(m.key ? t(m.key) : /^whd_gen: /.test(m.message) ? t("doomUnsupported", m.message.slice(9)) : m.message);
      worker.terminate(); worker = null;          // a fresh Python for the next try
    }
  };
  worker.onerror = (e) => { finish(); showError(e.message || "worker error"); worker = null; };
  const copy = rom ? rom.slice(0) : null;          // (the originals stay for another try)
  const lcopies = langs.map((l) => ({ code: l.code, rom: l.rom.slice(0) }));
  const pcopies = (parts || []).map((p) => ({ name: p.name, data: p.rom.slice(0) }));
  worker.postMessage({ type: "run", gid: game.id, rom: copy, langs: lcopies, parts: pcopies, stem: stemOf(current.name),
    args: optionArgs(current) },
    [...(copy ? [copy] : []), ...lcopies.map((l) => l.rom), ...pcopies.map((p) => p.data)]);
}

async function main() {
  const ids = await (await fetch("games/index.json", { cache: "no-cache" })).json();
  games = await Promise.all(ids.map(async (id) => (await fetch(`games/${id}/game.json`, { cache: "no-cache" })).json()));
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
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); pick(e.dataTransfer.files); });
  $("goBtn").addEventListener("click", generate);
  const ld = $("langDrop"), lf = $("langFile");
  ld.addEventListener("click", () => lf.click());
  ld.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); lf.click(); } });
  lf.addEventListener("change", () => { addLangs(lf.files); lf.value = ""; });
  ld.addEventListener("dragover", (e) => { e.preventDefault(); ld.classList.add("over"); });
  ld.addEventListener("dragleave", () => ld.classList.remove("over"));
  ld.addEventListener("drop", (e) => { e.preventDefault(); ld.classList.remove("over"); addLangs(e.dataTransfer.files); });
}

main();
