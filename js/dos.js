/* An MS-DOS game for DosAT (dosat-retro-go-sd), the PC core: the game comes out as it is, in the
 * folder that is its C: drive, with the text file that starts it and sets it up.
 *
 *   scan(files, folders, known)  what the chosen files are for DosAT, or null: nothing of its.
 *                                {disk} / {cd}: disk images, or a CD, with no game beside them;
 *                                else a game: {root, name, programs, cd, known, real, ...}
 *   defaults(game)               the options it starts with: a known game's measured ones
 *   dosFile(game, opts)          the text of its .dos
 *   makeZip(game, opts, progress) -> the .zip for the card, a Blob
 *
 * No page here (js/dosui.js has it), and nothing read whole: a game may bring its CD, of 700 MB.
 * Another core that takes the game in a folder would only need its own dosFile() and paths.
 */
import { zipFiles } from "./disc.js";

const JUNK = /^(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini|\._.*)$/i;
const PROGRAM = /\.(exe|com|bat)$/i, IMAGE = /\.(img|ima|dsk|vfd|flp)$/i, CD = /\.(iso|cue)$/i;

// ---------------------------------------------------------------------------- the files

async function itemsOf(files, folders) {
  const plain = files.map((f) => ({ path: f.gwxPath || f.name, name: f.name, size: f.size, date: f.lastModified,
    zip: !f.gwxDeep && /\.zip$/i.test(f.name) ? f : null,
    head: async (n) => new Uint8Array(await f.slice(0, n).arrayBuffer()), blob: async () => f }));
  // (a .zip beside the game's own programs is one more of its files)
  if (!plain.some((x) => x.zip) || plain.some((x) => PROGRAM.test(x.name))) return [...plain, ...folders.map((path) => ({ path, dir: true }))];
  const all = [];
  let stem = null;
  for (const x of plain) {
    if (!x.zip) { all.push(x); continue; }
    let zip = x.zip, inside = await zipFiles(zip, true).catch(() => []);
    // a download that wraps the game's own .zip
    const inner = inside.filter((e) => /\.zip$/i.test(e.name || "") && !e.bad);
    if (inner.length === 1 && !inside.some((e) => PROGRAM.test(e.name || ""))) inside = await zipFiles(zip = await inner[0].blob(), true).catch(() => []);
    stem = stem || x.name.replace(/\.zip$/i, "");
    all.push(...inside);
  }
  return Object.assign(all, { stem });
}

// A node is {name, dir, children} or {name, item}; each gets its DOS name (dos) and path
function treeOf(items) {
  const root = { name: "", dir: true, children: [] };
  for (const it of items) {
    const parts = it.path.split(/[\\/]+/).filter((p) => p && p !== "." && p !== "..");
    if (!parts.length || parts.some((p) => JUNK.test(p))) continue;
    let at = root;
    const folders = it.dir ? parts : parts.slice(0, -1);
    for (const name of folders) {
      let next = at.children.find((c) => c.dir && c.name.toUpperCase() === name.toUpperCase());
      if (!next) at.children.push(next = { name, dir: true, children: [] });
      at = next;
    }
    if (!it.dir) at.children.push({ name: parts.at(-1), item: it });
  }
  return root;
}

const VALID = /[A-Z0-9!#$%&'()\-@^_`{}~]/;
function dosClean(s) {
  let out = "", lossy = false;
  for (const ch of s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()) {
    if (VALID.test(ch)) out += ch;
    else { lossy = true; if (ch !== " " && ch !== ".") out += "_"; }
  }
  return { out, lossy };
}

// A name as DOS takes it (8.3), and as Windows would shorten it if it is longer: LONGNA~1.TXT
function dosName(name, taken, dir) {
  const dot = dir ? -1 : name.lastIndexOf(".");
  const b = dosClean(dot > 0 ? name.slice(0, dot) : name), e = dosClean(dot > 0 ? name.slice(dot + 1) : "");
  const base = b.out || "_", ext = e.out.slice(0, 3), whole = (x) => (ext ? `${x}.${ext}` : x);
  let dos = whole(base);
  if (b.lossy || e.lossy || !b.out || base.length > 8 || e.out.length > 3 || taken.has(dos)) {
    for (let n = 1; ; n++) { dos = whole(base.slice(0, 7 - `${n}`.length) + `~${n}`); if (!taken.has(dos)) break; }
  }
  taken.add(dos);
  return dos;
}

function nameTree(root) {
  const renamed = [], files = [], dirs = [];
  (function walk(n, dir) {
    const taken = new Set();
    n.children.sort((a, b) => (!!b.dir - !!a.dir) || (a.name < b.name ? -1 : 1));
    // (those already good keep their name, whatever the order)
    const fits = (c) => /^[^.]{1,8}(\.[^.]{1,3})?$/.test(c.name) && !dosClean(c.name.replace(".", "")).lossy;
    for (const c of [...n.children.filter(fits), ...n.children.filter((x) => !fits(x))]) {
      c.dos = dosName(c.name, taken, c.dir);
      c.path = dir + c.dos;
      if (c.dos !== c.name.toUpperCase()) renamed.push({ from: c.name, to: c.path });
      if (c.dir) { dirs.push(c); walk(c, c.path + "\\"); } else files.push(c);
    }
  })(root, "");
  return { renamed, files, dirs };
}

// ---------------------------------------------------------------------------- the programs

// "dos", or "win": what a program's header says it is for. (A DOS program may carry an LE or LX
// part: its extender's. One for Windows starts with a DOS one that only says so.)
async function kindOf(it) {
  if (/\.bat$/i.test(it.name)) return "bat";
  let b = await it.head(0x1000).catch(() => new Uint8Array(0));
  if (b.length < 0x40 || !((b[0] === 0x4d && b[1] === 0x5a) || (b[0] === 0x5a && b[1] === 0x4d))) return "dos";
  const at = b[0x3c] | b[0x3d] << 8 | b[0x3e] << 16 | b[0x3f] << 24;
  if (at < 0x40 || at > 0x20000 || at + 2 > it.size) return "dos";
  if (at + 0x40 > b.length) b = await it.head(at + 0x40);
  // PE; or NE, if it says Windows (Borland's DOS extender makes NE ones too: Jazz Jackrabbit)
  return b[at + 1] === 0x45 && (b[at] === 0x50 || (b[at] === 0x4e && [2, 4].includes(b[at + 0x36]))) ? "win" : "dos";
}

const INSTALLS = /^(_?INSTAL|SETUP|HDINST|MMINSTAL)/;
const NOT_THE_GAME = /^(_?INSTAL|SETUP|CONFIG|LOADFIX|SOUND|READKEY|SIMCGA|CGA|EGA|VGA|TANDY|MOUSE|KEYB|AUTOEXEC|UNINSTAL|CHOICE|README|LEEME|HELPME|CATALOG|ORDER|DEALERS|REGISTER|DEINSTAL|VESA|UNIVBE|DOS4GW|CWSDPMI|PKUNZIP|LHA|ARJ|SETSOUND|SNDSETUP|HDINST|IPXSETUP|SERSETUP|BOOTM|CRACK|DM\.|DWANGO)/;
const alnum = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
const dirOf = (path) => path.slice(0, Math.max(0, path.lastIndexOf("\\")));
const baseOf = (path) => path.slice(path.lastIndexOf("\\") + 1);

// Every program, the likeliest to be the game first
async function programsOf(files, hint, top) {
  const h = alnum(hint), list = files.filter((f) => PROGRAM.test(f.dos) && f.path !== "AUTOEXEC.BAT");
  const kinds = await Promise.all(list.map((f, i) => (i < 200 ? kindOf(f.item) : "dos")));
  return list.map((f, i) => {
    const base = alnum(f.dos.replace(/\..*/, "")), kind = kinds[i];
    let score = Math.min(9, Math.log2(1 + f.item.size / 1024)) - 10 * f.path.split("\\").length;    // (the game is usually the big one)
    if (kind === "win") score -= 200;
    if (kind === "bat") score -= 5;
    if (NOT_THE_GAME.test(f.dos)) score -= 100;
    if (h && base.length > 1 && (h.startsWith(base) || base.startsWith(h.slice(0, Math.max(3, base.length - 1))))) score += 50;
    if (base.length > 1 && base === alnum(baseOf(dirOf(f.path)) || top || "")) score += 55;            // (HOF\HOF.EXE)
    return { path: f.path, size: f.item.size, kind, score };
  }).sort((a, b) => b.score - a.score || (a.path < b.path ? -1 : 1));
}

// What a .BAT of the game's starts, its AUTOEXEC.BAT above all: {program, args, pre} or null.
// (DosAT has no COMMAND.COM: of a .BAT it takes little more than a line with a program)
async function startedBy(path, files, programs, deep = 0) {
  const f = files.find((x) => x.path === path);
  if (!f || f.item.bad || f.item.size > 8192) return null;
  const lines = new TextDecoder("windows-1252").decode(await (await f.item.blob()).arrayBuffer()).split(/[\r\n\x1a]+/).map((l) => l.trim().replace(/^@/, ""));
  let dir = dirOf(path);
  const run = [];
  for (const l of lines) {
    const cd = /^(?:cd|chdir)\s*(\\?)(.*)$/i.exec(l);
    if (cd) { dir = [cd[1] ? "" : dir, cd[2].replace(/^\\|\\$/g, "")].filter(Boolean).join("\\").toUpperCase(); continue; }
    if (!l || /^(echo|rem|cls|pause|exit|set|keyb|prompt|path|md|mkdir|ver|[a-z]:$|:)/i.test(l)) continue;
    const m = /^(?:call\s+|lh\s+|loadhigh\s+)?(\S+)\s*(.*)$/i.exec(l.replace(/\s*%\d/g, "").replace(/\s*[<>].*$/, ""));
    if (!m) continue;
    const name = m[1].replace(/^c:/i, "").toUpperCase();
    const whole = name.startsWith("\\") ? name.slice(1) : [dir, name].filter(Boolean).join("\\");
    const p = ["", ".COM", ".EXE", ".BAT"].map((e) => programs.find((x) => x.path === whole + e)).find(Boolean);
    if (p && p.path !== path) run.push({ p, line: `${m[1]} ${m[2]}`.trim(), args: m[2] });
  }
  // (one with jumps chooses among several by what the player has: the likeliest, alone)
  if (run.length > 1 && lines.some((l) => /\bgoto\b/i.test(l) || /^if\s+errorlevel/i.test(l))) run.splice(0, run.length, run.reduce((a, b) => (b.p.score > a.p.score ? b : a)));
  const last = run.pop();
  const next = last && last.p.kind === "bat" && deep < 2 ? await startedBy(last.p.path, files, programs, deep + 1) : null;
  if (next) return next;
  return last ? { program: last.p.path, args: last.args, pre: run.map((r) => r.line).join("; ") } : null;
}

// A known game: by the name and size of its program, and of the files that tell its edition
function knownOf(files, known) {
  const size = new Map(files.map((f) => [f.path, f.item.size]));
  // (the nearest the top: a copy may be in a subfolder)
  for (const f of [...files].sort((a, b) => a.path.split("\\").length - b.path.split("\\").length)) {
    for (const k of known) {
      if (k.exe[0] !== f.dos || k.exe[1] !== f.item.size) continue;
      const dir = f.path.slice(0, -f.dos.length);
      if ((k.with || []).every(([n, s]) => size.get(dir + n) === s) && !(k.without && size.has(dir + k.without))) return { ...k, program: f.path };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------- what they are

export const cleanName = (s) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 _\-!()&',]/g, " ")
  .replace(/ +/g, " ").trim().slice(0, 40).trim() || "GAME";

async function isCd(it) {
  // an ISO 9660 disc, in 2048 or 2352-byte sectors
  const b = await it.head(0x9400).catch(() => new Uint8Array(0));
  return [0x8001, 0x9311, 0x9319].some((o) => String.fromCharCode(...b.subarray(o, o + 5)) === "CD001");
}

export async function scan(files, folders, known) {
  const items = await itemsOf(files, folders);
  const there = items.filter((x) => !x.dir && !x.path.split(/[\\/]/).some((p) => JUNK.test(p)));
  if (!there.some((x) => PROGRAM.test(x.name))) {
    if (there.some((x) => IMAGE.test(x.name) && x.size >= 160 << 10)) return { disk: true };
    for (const x of there.filter((y) => /\.(iso|bin|img)$/i.test(y.name) && y.size > 1 << 20)) if (await isCd(x)) return { cd: true };
    return null;
  }
  let root = treeOf(items), top = null;
  // (the folder the game comes wrapped in, not one of its own)
  while (root.children.length === 1 && root.children[0].dir) { root = root.children[0]; top = root.name; }
  const { renamed, files: all, dirs } = nameTree(root);
  const name = top || items.stem || "", programs = await programsOf(all, name, top), k = knownOf(all, known);
  const cd = all.filter((f) => CD.test(f.dos)).sort((a, b) => /\.cue$/i.test(b.dos) - /\.cue$/i.test(a.dos) || (a.path < b.path ? -1 : 1));
  // the likeliest program; if it is a .BAT, what it starts, or else the next one that is not
  let auto = await startedBy("AUTOEXEC.BAT", all, programs);
  if (!auto && programs[0].kind === "bat") {
    auto = await startedBy(programs[0].path, all, programs);
    const other = programs.find((p) => p.kind === "dos" && p.score > -50);
    if (!auto && other) auto = { program: other.path, args: "", pre: "" };
  }
  const real = programs.some((p) => p.kind === "dos");
  const game = { files: all, dirs, renamed, programs, auto, known: k, real: real || !!k, windows: !real && programs.some((p) => p.kind === "win"),
    name: cleanName(k ? k.name : name || baseOf(programs[0].path).replace(/\..*/, "")), size: all.reduce((n, f) => n + f.item.size, 0),
    cds: cd.map((f) => f.path.replaceAll("\\", "/")), bad: all.filter((f) => f.item.bad).map((f) => f.name),
    installer: !k && real && programs.filter((p) => p.kind !== "win").every((p) => INSTALLS.test(baseOf(p.path))) };
  return game;
}

// ---------------------------------------------------------------------------- the options

export const BUTTONS = ["up", "down", "left", "right", "a", "b", "time", "start", "select"];
export const KEYS_OF = { up: "up", down: "down", left: "left", right: "right", a: "space", b: "enter", time: "esc", start: "y", select: "n" };
export const KEY_NAMES = [..."abcdefghijklmnopqrstuvwxyz0123456789", ...Array.from({ length: 12 }, (_, i) => `f${i + 1}`),
  "enter", "space", "esc", "tab", "backspace", "shift", "rshift", "ctrl", "alt", "capslock", "up", "down", "left", "right",
  "home", "end", "pgup", "pgdn", "ins", "del", ...Array.from({ length: 10 }, (_, i) => `kp${i}`), "kpplus", "kpminus", "kpmul",
  "-", "=", "[", "]", "'", "`", "\\", ",", ".", "/", "semicolon", "click", "click2", "none"];

// What was typed for a button: a key, up to 3 at once (ctrl+x) or one after another (up up).
// -> as DosAT reads it ("": the button's own), or null
export function keyOf(text) {
  const v = String(text || "").trim().toLowerCase().replace(/\s*\+\s*/g, "+").replace(/^;$/, "semicolon");
  if (!v) return "";
  const keys = v.split(/[+ ]+/);
  return keys.length <= 3 && !(v.includes("+") && v.includes(" ")) && keys.every((k) => KEY_NAMES.includes(k)) && (keys.length === 1 || !keys.includes("none")) ? v : null;
}

const JIT = { jit: "true", jit_kb: "96" };
export function defaults(game) {
  const k = game.known || {}, cfg = k.cfg || {}, cpu = cfg.cpu || {}, dos = cfg.dos || {}, video = cfg.video || {};
  const keys = { ...(k.keys || {}) }, extra = {};
  // what the form does not show goes to the file as it was measured
  const shown = { cpu: ["cycles", "jit", "jit_kb"], dos: ["xms", "xms_kb", "ems"], video: ["vga_pages", "vga_hz"] };
  for (const [s, all] of Object.entries(cfg)) for (const [key, v] of Object.entries(all)) if (!(shown[s] || []).includes(key)) (extra[s] = extra[s] || {})[key] = v;
  const repeat = keys.repeat;
  delete keys.repeat;
  const run = game.known ? { program: k.program, args: k.args || "", pre: k.pre || "" }
    : game.auto || { program: game.programs[0] ? game.programs[0].path : "", args: "", pre: "" };
  return { name: game.name, ...run, cycles: cpu.cycles || "max", jit: cpu.jit === "true",
    // ("": as DosAT has it. A game nobody measured starts with what suits most)
    xms: dos.xms_kb || { true: "4096", false: "0" }[dos.xms] || (game.known ? "" : "4096"), ems: dos.ems || (game.known ? "" : "false"), sound: "both",
    pages: video.vga_pages || "", hz: video.vga_hz || "", mouse: !!k.mouse, keys, repeat, extra, cd: game.cds[0] || "" };
}

// Before the page's lines: where the program is, and what runs first
function commands(game, o) {
  const dir = dirOf(o.program), file = baseOf(o.program), stem = file.replace(/\.(EXE|COM)$/, "");
  // (CAT is CAT.COM or CAT.EXE: said which if both are there)
  const twins = ["EXE", "COM"].every((e) => game.files.some((f) => f.path === (dir ? dir + "\\" : "") + `${stem}.${e}`));
  const line = (s) => s.replace(/[\r\n]+/g, " ").trim();
  return [...(dir ? [`cd \\${dir}`] : []), ...o.pre.split(";").map(line).filter(Boolean), `${twins ? file : stem} ${line(o.args)}`.trim()];
}

export const cardName = (o) => cleanName(o.name);

export function dosFile(game, o) {
  const s = { cpu: { cycles: o.cycles }, dos: {}, cd: {}, sblaster: {}, video: {} }, name = cardName(o);
  if (o.jit) Object.assign(s.cpu, JIT);
  if (["0", "4096"].includes(o.xms)) s.dos.xms = o.xms === "0" ? "false" : "true"; else if (o.xms) s.dos.xms_kb = o.xms;
  if (o.ems) s.dos.ems = o.ems;
  if (o.cd) s.cd.image = o.cd;
  if (o.sound === "adlib" || o.sound === "none") s.sblaster.sbtype = "none";
  if (o.sound === "sb" || o.sound === "none") s.sblaster.oplmode = "none";
  if (o.pages) s.video.vga_pages = o.pages;
  if (o.hz) s.video.vga_hz = o.hz;
  for (const [k, v] of Object.entries(o.extra)) Object.assign(s[k] = s[k] || {}, v);
  const out = [`; ${name} -- /roms/dos/${name}.dos, for DosAT: the game goes in /dos/${name}/`,
    "; made with https://julenvitoria.github.io/game-prep-retro-go-sd/", ""];
  const put = (title, lines) => { if (lines.length) out.push(`[${title}]`, ...lines, ""); };
  const pair = ([k, v]) => `${k} = ${v}`;
  for (const [title, all] of Object.entries(s)) put(title, Object.entries(all).map(pair));
  put("gamepad", [...(o.mouse ? ["mouse = on"] : []), ...BUTTONS.map((b) => [b, keyOf(o.keys[b])]).filter(([, v]) => v).map(pair), ...(o.repeat ? [`repeat = ${o.repeat}`] : [])]);
  if (o.program) put("autoexec", commands(game, o));
  return out.join("\r\n");
}

// ---------------------------------------------------------------------------- the .zip

const CRC = new Uint32Array(256).map((_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const LIMIT = 0xfffffff0;                            // (a plain .zip, and a FAT32 card's biggest file)
const now = (d) => ((d.getFullYear() - 1980) << 25 | (d.getMonth() + 1) << 21 | d.getDate() << 16 | d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1) >>> 0;
const timeOf = (ms) => { const d = new Date(ms || Date.now()); return now(d.getFullYear() >= 1980 && d.getFullYear() < 2108 ? d : new Date(1980, 0, 1)); };

// The game as it is, stored: its files are the ones chosen, not copies of them in memory
export async function makeZip(game, o, progress = () => {}, signal = null) {
  const name = cardName(o), base = `dos/${name}/`, slash = (p) => p.replaceAll("\\", "/");
  const total = game.size || 1, parts = [], central = [];
  let at = 0, count = 0, done = 0;
  const add = async (path, blob, time, crcWanted) => {
    let crc = 0;
    if (blob.size) {
      crc = -1;
      const r = blob.stream().getReader();
      for (let c; !(c = await r.read()).done;) {
        if (signal) signal.throwIfAborted();
        const b = c.value;
        for (let i = 0; i < b.length; i++) crc = CRC[(crc ^ b[i]) & 255] ^ (crc >>> 8);
        progress(Math.min(1, (done += b.length) / total));
      }
      crc = ~crc >>> 0;
    }
    if (crcWanted !== undefined && crc !== crcWanted) throw new Error(`${path}: damaged .zip`);
    const n = new TextEncoder().encode(path), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    const fields = (v, o1) => { v.setUint16(o1, 20, true); v.setUint16(o1 + 2, 0x800, true); v.setUint32(o1 + 6, time, true); v.setUint32(o1 + 10, crc, true);
      v.setUint32(o1 + 14, blob.size, true); v.setUint32(o1 + 18, blob.size, true); v.setUint16(o1 + 22, n.length, true); };
    h.setUint32(0, 0x04034b50, true); fields(h, 4);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); fields(c, 6); c.setUint32(42, at, true);
    if (path.endsWith("/")) c.setUint32(38, 0x10, true);
    parts.push(h, n, blob);
    central.push(c, n);
    at += 30 + n.length + blob.size;
    count++;
  };
  if (game.size > LIMIT || game.files.length + game.dirs.length > 65000) throw new Error("> 4 GB");
  await add(`roms/dos/${name}.dos`, new Blob([dosFile(game, o)]), timeOf());
  for (const d of [{ path: "" }, ...game.dirs]) await add(base + (d.path ? slash(d.path) + "/" : ""), new Blob([]), timeOf());
  for (const f of game.files) {
    const it = f.item;
    let blob = await it.blob(), crc = it.crc;
    if (/\.CUE$/.test(f.dos) && it.size < 1 << 16) {
      // the files it names, by the names they have now
      const old = await blob.text(), dir = f.path.slice(0, -f.dos.length);
      const text = old.replace(/^(\s*FILE\s+)(?:"([^"]+)"|(\S+))/gim, (all, start, quoted, bare) => {
        const want = (quoted || bare).split(/[\\/]/).pop().toLowerCase();
        const t = game.files.find((x) => x.path === dir + x.dos && x.name.toLowerCase() === want);
        return t ? `${start}"${t.dos}"` : all;
      });
      if (text !== old) { blob = new Blob([text]); crc = undefined; }
    }
    await add(base + slash(f.path), blob, it.time || timeOf(it.date), crc);
  }
  const size = central.reduce((n, p) => n + p.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true);
  end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...central, end], { type: "application/zip" });
}
