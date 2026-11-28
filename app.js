/* The page: pick a ROM, tell the game by its SHA-1, run its extractor (worker.js) and hand
 * back the .dat with where it goes on the SD card. Games come from games/index.json and
 * each games/<id>/game.json (written by tools/vendor.py). */
"use strict";

const T = {
  en: {
    lead: "Some Game & Watch ports need files made from the original game's ROM. This page makes them from your own ROM, right here in your browser: the ROM is never uploaded anywhere.",
    dropTitle: "Drop your ROM here",
    dropHint: "or click to choose it (.sfc / .smc)",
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

const $ = (id) => document.getElementById(id);
let lang = "en";
let games = [];            // the manifests
let current = null;        // {game, rom, sha1, name}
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
  if (current && !current.game) showUnknown();
}

function renderGames() {
  $("games").innerHTML = games.map((g) => {
    const roms = Object.values(g.sha1).join("<br>");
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

function showUnknown() {
  const list = games.flatMap((g) => Object.values(g.sha1)).join(", ");
  $("unknown").textContent = t("unknown", current.sha1, list);
  $("unknown").hidden = false;
}

async function pick(file) {
  if (!file) return;
  reset();
  if (!(window.crypto && crypto.subtle)) { $("unknown").textContent = t("noCrypto"); $("unknown").hidden = false; return; }
  const rom = await file.arrayBuffer();
  const h = await sha1(stripHeader(rom));
  const game = games.find((g) => h in g.sha1) || null;
  current = { game, rom, sha1: h, name: file.name };
  if (!game) { showUnknown(); return; }
  $("gameName").textContent = game.name;
  $("romLabel").textContent = game.sha1[h];
  $("romFile").textContent = `${file.name} · SHA-1 ${h}`;
  $("goBtn").disabled = false;
  $("goBtn").hidden = false;
  $("picked").hidden = false;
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
  $("steps").innerHTML = [t("stepCopy", d.name, g.sd_path), t("stepAlso", also, g.port + "/releases"), t("stepRom")]
    .map((s) => `<li>${s}</li>`).join("");
  $("done").hidden = false;
  $("goBtn").hidden = true;                       // (done: the download is the next step)
}

function generate() {
  if (!current || !current.game) return;
  const { game, rom } = current;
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
      showDone({ game, name: m.name, url });
    } else if (m.type === "error") {
      finish();
      $("log").textContent += "\n" + m.detail + "\n";
      showError(m.key ? t(m.key) : m.message);
      worker.terminate(); worker = null;          // a fresh Python for the next try
    }
  };
  worker.onerror = (e) => { finish(); showError(e.message || "worker error"); worker = null; };
  const copy = rom.slice(0);                       // (the original stays for another try)
  worker.postMessage({ type: "run", gid: game.id, rom: copy }, [copy]);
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
  file.addEventListener("change", () => { pick(file.files[0]); file.value = ""; });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); pick(e.dataTransfer.files[0]); });
  $("goBtn").addEventListener("click", generate);
}

main();
