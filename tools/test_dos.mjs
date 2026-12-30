// js/dos.js with games made up here (nobody's files). With folders or .zip files of real games as
// arguments, what the page makes of each is printed too: node tools/test_dos.mjs ~/dos/*
import { readFileSync, readdirSync, statSync, openAsBlob } from "node:fs";
import { join, basename, relative } from "node:path";
import { scan, defaults, dosFile, makeZip, keyOf } from "../js/dos.js";
import { zipFiles } from "../js/disc.js";

const known = JSON.parse(readFileSync(new URL("dosat/known.json", import.meta.url)));
let bad = 0;
const ok = (what, got, want) => {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a !== b) { bad++; console.log(`FAILED ${what}\n  got  ${a}\n  want ${b}`); } else console.log(`ok ${what}`);
};
const file = (path, data = "x") => Object.assign(new File([data], path.split("/").pop()), { gwxPath: path, gwxDeep: path.split("/").length > 2 });
const exe = (sig = "", size = 5000, os = 2) => { const b = new Uint8Array(size); b.set([0x4d, 0x5a]); if (sig) { b[0x3c] = 0x80; b.set([...sig].map((c) => c.charCodeAt(0)), 0x80); if (sig === "NE") b[0xb6] = os; } return b; };
const made = async (g, o) => zipFiles(await makeZip(g, o || defaults(g)), true);
const text = async (e) => (await e.blob()).text();

{ // a folder in a folder, long names, an AUTOEXEC.BAT
  const g = await scan([file("Wrap/My Game/GAME.EXE", exe()), file("Wrap/My Game/SETUP.EXE", exe()), file("Wrap/My Game/A long name.dat"), file("Wrap/My Game/A long nameb.dat"),
    file("Wrap/My Game/DATA/x.y"), file("Wrap/My Game/.DS_Store"), file("Wrap/My Game/AUTOEXEC.BAT", "@echo off\r\nsound\r\ngame /v\r\n"), file("Wrap/My Game/SOUND.COM")], ["Wrap/My Game/SAVES"], known);
  ok("name", g.name, "My Game");
  ok("names", g.renamed, [{ from: "A long name.dat", to: "ALONGN~1.DAT" }, { from: "A long nameb.dat", to: "ALONGN~2.DAT" }]);
  ok("autoexec", g.auto, { program: "GAME.EXE", args: "/v", pre: "sound" });
  const z = await made(g);
  ok("zip", z.map((e) => e.path), ["roms/dos/My Game.dos", "dos/My Game/", "dos/My Game/DATA/", "dos/My Game/SAVES/", "dos/My Game/AUTOEXEC.BAT", "dos/My Game/GAME.EXE",
    "dos/My Game/SETUP.EXE", "dos/My Game/SOUND.COM", "dos/My Game/ALONGN~1.DAT", "dos/My Game/ALONGN~2.DAT", "dos/My Game/DATA/X.Y"].sort((a, b) => z.findIndex((e) => e.path === a) - z.findIndex((e) => e.path === b)));
  ok(".dos", (await text(z[0])).split("\r\n").slice(3).join("|"), "[cpu]|cycles = max||[dos]|xms = true|ems = false||[autoexec]|sound|GAME /v|");
}
{ // which system a program is for
  const g = await scan([file("G/A.EXE", exe("PE")), file("G/B.EXE", exe("NE")), file("G/C.EXE", exe("LE")), file("G/D.EXE", exe("LX")), file("G/E.EXE", exe()), file("G/F.EXE", exe("NE", 5000, 1))], [], known);
  ok("kinds", Object.fromEntries(g.programs.map((p) => [p.path, p.kind])), { "C.EXE": "dos", "D.EXE": "dos", "E.EXE": "dos", "F.EXE": "dos", "A.EXE": "win", "B.EXE": "win" });
  const w = await scan([file("G/A.EXE", exe("PE"))], [], known);
  ok("windows", [w.real, w.windows], [false, true]);
}
{ // a CD beside the game, its .cue naming a long name
  const g = await scan([file("G/P/PLAY.EXE", exe()), file("G/The Disc.cue", 'FILE "The Disc.bin" BINARY\n  TRACK 01 MODE1/2352\n'), file("G/The Disc.bin")], [], known);
  const z = await made(g), get = (p) => z.find((e) => e.path === `dos/G/${p}`);
  ok("cd image", /\[cd\]\r\nimage = THEDIS~1\.CUE/.test(await text(z[0])), true);
  ok("cue", (await text(get("THEDIS~1.CUE"))).split("\n")[0], 'FILE "THEDIS~1.BIN" BINARY');
  ok("folder", (await text(z[0])).includes("[autoexec]\r\ncd \\P\r\nPLAY"), true);
}
{ // not a game: disks, a CD; an installer; nothing
  const iso = new Uint8Array(2 << 20); iso.set([..."CD001"].map((c) => c.charCodeAt(0)), 0x8001);
  ok("disks", await scan([file("a.img", new Uint8Array(1474560))], [], known), { disk: true });
  ok("cd", await scan([file("a.iso", iso)], [], known), { cd: true });
  ok("nothing", await scan([file("a.sfc")], [], known), null);
  ok("installer", (await scan([file("G/INSTALL.EXE", exe()), file("G/DATA.1")], [], known)).installer, true);
  const z = new Uint8Array(await (await makeZip(await scan([file("G/A.COM", "hello")], [], known), { name: "G", program: "A.COM", args: "", pre: "", keys: {}, extra: {} })).arrayBuffer());
  z[z.lastIndexOf(0x68, z.length - 200)] ^= 1;       // (a letter of "hello")
  const g = await scan([new File([z], "x.zip")], [], known);
  ok("damaged", await makeZip(g, defaults(g)).then(() => "made", (e) => /damaged/.test(e.message)), true);
}
{ // the known ones, by size; the five with the translator
  const doom = [file("D/DOOM.EXE", exe("", 709905)), file("D/DOOM.WAD", new Uint8Array(11159840)), file("D/SETUP.EXE", exe())];
  const g = await scan(doom, [], known), o = defaults(g), f = dosFile(g, o);
  ok("doom", g.known.name, "Doom");
  ok("doom's", ["jit = true", "jit_kb = 96", "xms_kb = 8192", "vga_stride = 16384", "vga_pages = 2", "vsync_lock = 2", "b = ctrl"].filter((x) => !f.includes(x)), []);
  ok("without it", dosFile(g, { ...o, jit: false }).includes("jit"), false);
  ok("another edition", (await scan([file("D/DOOM.EXE", exe("", 709905)), file("D/DOOM.WAD")], [], known)).known, null);
  ok("translator", known.filter((k) => k.cfg?.cpu?.jit).map((k) => k.name), ["Dark Forces (CD)", "Doom", "Doom II", "Heretic", "Hexen"]);
  ok("keys", known.flatMap((k) => Object.entries(k.keys || {}).filter(([b, v]) => b !== "repeat" && keyOf(v) === null)), []);
}
ok("typed keys", ["Ctrl + X", "up up", "", ";", "ctrl+", "foo", "up a+b"].map(keyOf), ["ctrl+x", "up up", "", "semicolon", null, null, null]);

for (const p of process.argv.slice(2)) {
  const files = [], dirs = [];
  if (statSync(p).isDirectory()) {
    for (const e of readdirSync(p, { recursive: true, withFileTypes: true })) {
      const full = join(e.parentPath || e.path, e.name), path = basename(p) + "/" + relative(p, full);
      if (e.isDirectory()) dirs.push(path);
      else files.push(Object.assign(new File([await openAsBlob(full)], e.name), { gwxPath: path, gwxDeep: path.split("/").length > 2 }));
    }
  } else files.push(new File([await openAsBlob(p)], basename(p)));
  const g = await scan(files, dirs, known);
  if (!g || g.disk || g.cd) { console.log(`${basename(p)}: ${JSON.stringify(g)}`); continue; }
  const o = defaults(g);
  console.log(`${basename(p)}: ${g.known ? "KNOWN " + g.known.name : "-"} real=${g.real} inst=${g.installer} auto=${JSON.stringify(g.auto)} -> ${o.program} ${o.args} pre=${o.pre} cd=${o.cd} ren=${g.renamed.length} [${g.programs.slice(0, 3).map((x) => x.path + ":" + x.kind)}]`);
}
process.exit(bad ? 1 : 0);
