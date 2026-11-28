/* The page: pick a ROM (plus, for Zelda 3, translated ROMs), tell the game by its SHA-1, run its extractor (worker.js) and hand
 * back the .dat with where it goes on the SD card. Games come from games/index.json and
 * each games/<id>/game.json (written by tools/vendor.py). */
"use strict";

const T = {
  en: {
    lead: "Some Game & Watch ports need files made from the original game's ROM. This page makes them from your own ROM, right here in your browser: the ROM is never uploaded anywhere.",
    dropTitle: "Drop your ROM here",
    dropHint: "or click to choose it (.sfc / .smc)",
    langTitle: "Extra languages (optional)",
    langHelp: "The Zelda 3 port can switch language in its PAUSE/SET menu. Add translated ROMs, or the translation's patch (.ips / .bps / .ups, or its .zip) to apply to the USA ROM above, which is always the base.",
    langAdd: "+ Add translated ROMs or patches",
    langBad: (list) => `Not a translation this extractor knows: ${list}`,
    patched: (sha) => `patched: SHA-1 ${sha}`,
    cantPatch: (m) => `could not apply it: ${m}`,
    noPatch: "no patch or ROM inside",
    remove: "Remove",
    generate: "Make the assets file",
    firstTime: "The first time, the browser downloads Python (about 10 MB); later it comes from its cache.",
    loadingPython: "Loading Python…",
    loadingPackages: "Loading the libraries the tool needs…",
    loadingFiles: "Preparing the extractor…",
    extracting: "Extracting the assets… this can take a minute or two",
    reading: "Reading the ROM…",
    log: "Extractor output",
    download: (f) => `Download ${f}`,
    stepCopy: (f, p) => `Copy <code>${f}</code> to <code>${p}</code> on the SD card.`,
    stepAlso: (list, url) => `The port's own files go next to it: ${list} — from the <a href="${url}">port's release</a>.`,
    stepRom: "The ROM itself is not needed on the card.",
    stepLang: "Choose the language in the game's PAUSE/SET menu (Language).",
    ignored: (list) => `Not used (not a ROM this game takes): ${list}`,
    needsBase: (game, base) => `To add languages to ${game}, also choose the base ROM: ${base}.`,
    twoGames: "Choose the ROMs of one game at a time.",
    plusLangs: (list) => `+ languages, with their ROMs: ${list}`,
    unknownMany: (list) => `None of these is a ROM the extractors take: ${list}.`,
    unknown: (h, list) => `This ROM is not one the extractors take (SHA-1 ${h}). Supported: ${list}. Check you have exactly that version, unmodified.`,
    failed: (m) => `It did not work: ${m}`,
    noPython: "Python could not be loaded (it comes from cdn.jsdelivr.net): check the internet connection, or that nothing blocks that site, and try again.",
    noCrypto: "This browser cannot compute the ROM's SHA-1 here (open the page over https).",
    gamesTitle: "Supported games",
    colGame: "Game", colRom: "ROM it takes", colFile: "File it makes",
    privacy: "Everything runs in your browser with Pyodide (Python for the web), using the same extractor each port builds with. No ROM is included, stored or sent.",
    footer: "Not affiliated with Nintendo. Extractors by snesrev and sylverb (MIT).",
    via: (port, c) => `extractor from ${port} @ ${c}`,
  },
  es: {
    lead: "Algunos ports de la Game & Watch necesitan archivos sacados de la ROM del juego original. Esta página los genera a partir de tu propia ROM, aquí mismo en tu navegador: la ROM no se sube a ningún sitio.",
    dropTitle: "Arrastra aquí tu ROM",
    dropHint: "o haz clic para elegirla (.sfc / .smc)",
    langTitle: "Idiomas adicionales (opcional)",
    langHelp: "El port de Zelda 3 puede cambiar de idioma en su menú PAUSE/SET. Añade ROMs traducidas, o el parche de la traducción (.ips / .bps / .ups, o su .zip) para aplicarlo a la ROM USA de arriba, que es siempre la base.",
    langAdd: "+ Añadir ROMs traducidas o parches",
    langBad: (list) => `No es una traducción que conozca este extractor: ${list}`,
    patched: (sha) => `parcheada: SHA-1 ${sha}`,
    cantPatch: (m) => `no se ha podido aplicar: ${m}`,
    noPatch: "no contiene parches ni ROMs",
    remove: "Quitar",
    generate: "Generar el archivo de assets",
    firstTime: "La primera vez el navegador descarga Python (unos 10 MB); después lo toma de su caché.",
    loadingPython: "Cargando Python…",
    loadingPackages: "Cargando las librerías que necesita la herramienta…",
    loadingFiles: "Preparando el extractor…",
    extracting: "Extrayendo los assets… puede tardar un minuto o dos",
    reading: "Leyendo la ROM…",
    log: "Salida del extractor",
    download: (f) => `Descargar ${f}`,
    stepCopy: (f, p) => `Copia <code>${f}</code> en <code>${p}</code> de la tarjeta SD.`,
    stepAlso: (list, url) => `Junto a él van los archivos del propio port: ${list} — de la <a href="${url}">release del port</a>.`,
    stepRom: "La ROM no hace falta en la tarjeta.",
    stepLang: "Elige el idioma en el menú PAUSE/SET del juego (Idioma).",
    ignored: (list) => `No se usan (no son ROMs que admita este juego): ${list}`,
    needsBase: (game, base) => `Para añadir idiomas a ${game}, elige también la ROM base: ${base}.`,
    twoGames: "Elige las ROMs de un solo juego cada vez.",
    plusLangs: (list) => `+ idiomas, con sus ROMs: ${list}`,
    unknownMany: (list) => `Ninguna de estas es una ROM que admitan los extractores: ${list}.`,
    unknown: (h, list) => `Esta ROM no es una de las que admiten los extractores (SHA-1 ${h}). Admitidas: ${list}. Comprueba que tienes exactamente esa versión, sin modificar.`,
    failed: (m) => `No ha funcionado: ${m}`,
    noPython: "No se ha podido cargar Python (se descarga de cdn.jsdelivr.net): comprueba la conexión a internet, o que nada bloquee ese sitio, y vuelve a intentarlo.",
    noCrypto: "Este navegador no puede calcular aquí la huella SHA-1 de la ROM (abre la página por https).",
    gamesTitle: "Juegos admitidos",
    colGame: "Juego", colRom: "ROM que admite", colFile: "Archivo que genera",
    privacy: "Todo se ejecuta en tu navegador con Pyodide (Python para la web), usando el mismo extractor con el que se compila cada port. No se incluye, guarda ni envía ninguna ROM.",
    footer: "Sin relación con Nintendo. Extractores de snesrev y sylverb (MIT).",
    via: (port, c) => `extractor de ${port} @ ${c}`,
  },
};

const LANG_NAMES = {
  en: { de: "German", fr: "French", "fr-c": "French (Canada)", en: "English (Europe)", es: "Spanish",
        pl: "Polish", pt: "Portuguese", redux: "English Redux", nl: "Dutch", sv: "Swedish" },
  es: { de: "Alemán", fr: "Francés", "fr-c": "Francés (Canadá)", en: "Inglés (Europa)", es: "Español",
        pl: "Polaco", pt: "Portugués", redux: "English Redux", nl: "Neerlandés", sv: "Sueco" },
};
const langName = (code) => LANG_NAMES[lang][code] || code;

const $ = (id) => document.getElementById(id);
let lang = "en";
let games = [];            // the manifests
let current = null;        // {game, rom, sha1, name, langs: [{code, rom, name}], ignored: [names]}
let lastStatus = null, lastError = null, lastDone = null;
let worker = null, timer = null;

function t(key, ...a) { const v = T[lang][key]; return typeof v === "function" ? v(...a) : v; }

function setLang(l) {
  lang = l;
  try { localStorage.setItem("lang", l); } catch (e) { /* private mode */ }
  document.documentElement.lang = l;
  document.querySelectorAll("[data-t]").forEach((el) => { el.textContent = t(el.dataset.t); });
  document.querySelectorAll(".lang button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.lang === l));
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

function generate() {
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

  if (!worker) worker = new Worker("worker.js");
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
  let saved = null;
  try { saved = localStorage.getItem("lang"); } catch (e) { /* private mode */ }
  const ids = await (await fetch("games/index.json", { cache: "no-cache" })).json();
  games = await Promise.all(ids.map(async (id) => (await fetch(`games/${id}/game.json`, { cache: "no-cache" })).json()));
  setLang(saved || ((navigator.language || "").toLowerCase().startsWith("es") ? "es" : "en"));

  document.querySelectorAll(".lang button").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang)));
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
