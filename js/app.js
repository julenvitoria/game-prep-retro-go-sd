/* The page: pick a ROM (plus, for Zelda 3, translated ROMs), tell the game by its SHA-1, run its extractor (worker.js) and hand
 * back the .dat with where it goes on the SD card. Games come from games/index.json and
 * each games/<id>/game.json (written by tools/vendor.py). */

import { LANGS, initialLang, saveLang, setLang as setI18n, t, applyTexts } from "./i18n.js";
import { applyPatch, unzip, isPatchName, isZipName } from "./patch.js";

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
  if (lastStatus) $("busyText").textContent = t(lastStatus);
  if (lastError) showError(lastError);
  if (lastDone) showDone(lastDone);
  if (current) showPicked();
}

function renderGames() {
  $("games").innerHTML = games.map((g) => {
    let roms = Object.values(g.sha1).join("<br>");
    if (g.languages) {
      const codes = [...new Set(Object.values(g.languages.sha1).map((v) => v[0]))];
      roms += `<br><span class="muted">${t("plusLangs", codes.map(langName).join(", "))}</span>`;
    }
    const port = g.port.replace("https://github.com/", "");
    return `<tr><td>${g.name}<br><span class="muted">${t("via", `<a href="${g.port}">${port}</a>`, g.core_commit.slice(0, 7))}</span></td>` +
           `<td>${roms}</td><td><code>${g.sd_path}</code></td></tr>`;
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
  $("logBox").hidden = true;
}

async function pick(fileList) {
  const files = [...(fileList || [])];
  if (!files.length) return;
  reset();
  current = null;
  if (!(window.crypto && crypto.subtle)) { $("unknown").textContent = t("noCrypto"); $("unknown").hidden = false; return; }
  const items = await Promise.all(files.map(async (f) => {
    const rom = await f.arrayBuffer();
    return { name: f.name, rom, sha1: await sha1(stripHeader(rom)) };
  }));
  // what each file is: a game's base ROM, or one of its languages
  const bases = [], langs = [], ignored = [];
  for (const it of items) {
    const g = games.find((x) => it.sha1 in x.sha1);
    const lg = games.find((x) => x.languages && it.sha1 in x.languages.sha1);
    if (g) bases.push({ ...it, game: g });
    else if (lg) langs.push({ ...it, game: lg, code: lg.languages.sha1[it.sha1][0] });
    else ignored.push(it);
  }
  const ids = new Set([...bases, ...langs].map((x) => x.game.id));
  current = { items, bases, langs, ignored, game: null };
  if (ids.size > 1) current.error = "twoGames";
  else if (!bases.length && langs.length) current.error = "needsBase";
  else if (!bases.length) current.error = "unknown";
  else {
    const base = bases[0];
    const seen = new Set();
    Object.assign(current, {
      game: base.game, rom: base.rom, sha1: base.sha1, name: base.name,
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
  (await getWorker()).postMessage({ type: "preload", packages: game.packages });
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
    } else if (c.items.length === 1) {
      msg = t("unknown", c.items[0].sha1, games.flatMap((g) => Object.values(g.sha1)).join(", "));
    } else msg = t("unknownMany", c.items.map((i) => i.name).join(", "));
    $("unknown").textContent = msg;
    $("unknown").hidden = false;
    return;
  }
  $("gameName").textContent = c.game.name;
  $("romLabel").textContent = c.game.sha1[c.sha1];
  $("romFile").textContent = `${c.name} · SHA-1 ${c.sha1}`;
  renderLangs();
  const extra = [...c.ignored, ...c.bases.slice(1)];
  $("ignored").hidden = !extra.length;
  $("ignored").textContent = extra.length ? t("ignored", extra.map((i) => i.name).join(", ")) : "";
  if (!lastDone) { $("goBtn").hidden = false; $("goBtn").disabled = !!lastStatus; }
  $("picked").hidden = false;
}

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

function status(key) {
  lastStatus = key;
  $("busyText").textContent = t(key);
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
  const steps = [t("stepCopy", d.name, g.sd_path), t("stepAlso", also, g.port + "/releases")];
  if (d.langs) steps.push(t("stepLang"));
  steps.push(t("stepRom"));
  $("steps").innerHTML = steps.map((s) => `<li>${s}</li>`).join("");
  $("done").hidden = false;
  $("goBtn").hidden = true;                       // (done: the download is the next step)
}

async function generate() {
  if (!current || !current.game) return;
  const { game, rom, langs } = current;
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
  const finish = () => { clearInterval(timer); $("busy").hidden = true; lastStatus = null; $("goBtn").disabled = false; };
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === "status") status(m.key);
    else if (m.type === "log") { $("log").textContent += m.text + "\n"; }
    else if (m.type === "done") {
      finish();
      const url = URL.createObjectURL(new Blob([m.data], { type: "application/octet-stream" }));
      showDone({ game, name: m.name, url, langs: langs.length });
    } else if (m.type === "error") {
      finish();
      $("log").textContent += "\n" + m.detail + "\n";
      showError(m.key ? t(m.key) : m.message);
      worker.terminate(); worker = null;          // a fresh Python for the next try
    }
  };
  worker.onerror = (e) => { finish(); showError(e.message || "worker error"); worker = null; };
  const copy = rom.slice(0);                       // (the originals stay for another try)
  const lcopies = langs.map((l) => ({ code: l.code, rom: l.rom.slice(0) }));
  worker.postMessage({ type: "run", gid: game.id, rom: copy, langs: lcopies }, [copy, ...lcopies.map((l) => l.rom)]);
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
