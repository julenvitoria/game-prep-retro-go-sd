# How it works

*[Leer en español](how-it-works.es.md) · [Back to the README](../README.md)*

The page runs each port's own extractor, the Python tool its `make` runs, unchanged, with
[Pyodide](https://pyodide.org) (Python compiled for the browser), so the file is the same
one a build of the port makes. Each game's tool is copied into `games/<id>/` from a
given commit of the port (the one its release is built from), which `game.json` records.

## The page's files

- `index.html`, `js/app.js`: the page. `js/patch.js`: IPS / BPS / UPS and .zip, in the browser.
- `js/archive.js`, `js/7z.js`, `js/7z-worker.js`: a `.7z` turned into a `.zip` before anything
  else, so that every game may come in one. The decoder is plain JavaScript and knows what 7-Zip
  makes unless told otherwise: LZMA and LZMA2, with or without the filters for programs (BCJ,
  BCJ2) and Delta, or stored; each file is checked against its CRC. The `.zip` is not
  compressed: the page reads the files where they are. `tools/test_7z.py` checks it.
- `js/scratch.js`: what is too big for a phone's memory (a disc out of its `.7z`, the `.chd`) is
  written to the private folder a browser gives each site on the device's disk, and deleted when
  something else is chosen or the page is closed. A browser without it keeps it in memory.
- While it works, the page asks for the screen to stay on: a phone would put it out, and stop.
- `js/i18n.js`, `js/lang/*.js`: its 12 languages, as in [gnw-catalog](https://github.com/julenvitoria/gnw-catalog) (browser language first, the choice remembered, English for a missing text). A new language is one file in `js/lang/` and a line in `js/i18n.js`. `worker.js`: runs Pyodide off the page's thread.
- `pyodide/`: Pyodide itself (core + the wheels the games need, about 29 MB, of which GameMaker alone uses numpy's 12), served by this
  site rather than a CDN; `tools/fetch_pyodide.py` brings it from Pyodide's GitHub release,
  checking each wheel's SHA-256. jsDelivr, same version, is only a fallback.
- `sw.js`: offline support. The page and the extractors are kept on the first visit, Pyodide
  as it is used: after one run, the page works without a connection.
- Python starts loading as soon as a ROM is recognised, so pressing the button is quick.
- `runner.py`: runs one tool as its Makefile does; shared with `tools/run_local.py`.
- `tools/vendor.py`: copies a port's tool into `games/<id>/` and writes its manifest.
- `wasi.js`: a small WASI for running a command-line tool compiled to WebAssembly in the
  worker, with its files in memory (`whd_gen`).
- `tools/whd_gen/`: the WebAssembly build of `whd_gen` (clang 18 + wasi-sdk 22's sysroot,
  fetched from its GitHub release).
- `tools/run_local.py ROM [LANGUAGE_ROM...]`: the same run with this machine's Python
  (`pip install -r requirements.txt`), to compare against the port's own `make` output.
- `tools/lua/`: Lua as WebAssembly and the `lupa` module over it, for TIC-80's cart tool.
  `tools/test_tic.py PORT`: the TIC-80 card in a headless Chromium against `tic_prep.py` here.
- `tools/openbor/`: the OpenBOR port's two C tools as WebAssembly, and the games it knows
  (`known.json`). `tools/test_openbor.py PORT [PACK...]`: the OpenBOR card in a headless Firefox
  against the port's `prepare.py` here, with a tiny game made for it or with real ones.
- `tools/sndfile/`: libsndfile as WebAssembly and the `soundfile` module over it, for
  GameMaker's packer. `tools/test_gmr.py [GAME...]`: the GameMaker card in a headless
  Chromium against `gmr_prep.py` here; `tools/gmr_fixture.py`: a synthetic game for it.

## Per game

### EarthBound

Brian Pugh's port ships its own converter: a Rust crate (`tools/converter`, MIT) that compiles
to a zero-import WebAssembly module with a recipe that rebuilds `earthbound_assets.dat` from the
ROM byte for byte, checking the ROM's SHA-1 and the result's SHA-256 itself. This page runs that
module (`processor.js`, gwrg-dist-spec's processor ABI, modelled on the port's own host) instead
of Python. `.github/workflows/earthbound.yml` builds it from the port's latest release, with the
Rust version the port's CI pins, and records the commits in `games/earthbound/game.json`: the
`.dat` must match that release's `EarthBound.bin` and `earthbound.ro`. It checks for a new release
every Monday. The port's own page, https://brianpugh.github.io/retro-go-sd-earthbound/, does the
same and is linked from the game's card.

### GameMaker Studio 1.x

The GameMaker core plays `.gmr` packs, which the port's `tools/gmr_prep.py` makes from a game
as it comes: it finds the data file (`data.win`, `game.droid`…) in the `.zip`, `.apk` or
`.exe`, or among the files chosen, and runs `pack.py` (pictures to 8-bit images, sounds to
IMA ADPCM, the music to ADPCM or a smaller Ogg as it fits) and `gmkeys.py` (the `.keys` file,
the console's buttons as the keys the game reads). The page runs those scripts unchanged with
Pyodide's numpy and Pillow, and returns the pack and its `.keys` in a `.zip` with their place
on the card (`roms/gmr/`). The loose files go in a folder named for the game (its name in the
data file), which names the pack; an archive keeps its own name.

Some games keep sounds outside the data file: the music as loose `.ogg` files, audio groups as
`audiogroup1.dat`… `pack.py` looks for them by name in all it is given, as they may be in another
folder than the data file (PortMaster's `gamedata/` and `assets/`) or inside the `.apk` that comes
with the game, so a dropped folder goes to it whole; only what is in the data file's own folder is packed as the game's included files. A sound
that is not found is silent in the pack, and the page names it.

`pack.py` decodes and encodes Ogg Vorbis with Python's `soundfile`, which is libsndfile, and
Pyodide has no libsndfile. So `games/gmr/tools/soundfile.py` (from `tools/sndfile/`) stands in
for it: the same calls `pack.py` makes (`read`, `info`, `SoundFile` for writing), each a run of
`sndfile.wasm`, which is libsndfile 1.2.2 with libvorbis 1.3.7 and libogg 1.3.5 (the versions the
`soundfile` wheels bundle), built unchanged by `tools/sndfile/build.py` (its `main.c` makes the
calls `soundfile` makes, in its order). Decoded sounds match a PC's to the last bit except for
about 0.05% of samples, off by one: two PC builds of libsndfile differ between themselves as
much (float rounding). Samples past full scale are clipped, which libsndfile's own int16 reading
does not do for Vorbis: it changes their sign, a click in a loud sound. The pack is otherwise the same file, chunk by chunk, as `gmr_prep.py`
makes on a PC; `tools/test_gmr.py` checks this in a headless Chromium, on a synthetic game
(`tools/gmr_fixture.py`) or on real ones.

### Mega-CD / Sega CD

The one game here with no tool of its port's: the core reads a disc as a `.cue` with its files or
as a `.chd` (MAME's format), but it has no memory for the blocks of 8 sectors that `chdman` makes
by itself. It takes blocks of 2, what `chdman createcd -hs 4896 -c cdzl,cdfl` makes, and that is
the kind of file the page writes. `js/disc.js` reads the `.cue` and finds its files (loose or in a
`.zip`), and `js/chd.js` writes the `.chd`: data sectors deflated, without the error correction
that can be computed again, music as FLAC, every block on its own, and the disc's SHA-1 in the
header as `chdman` puts it. Both compressors are the page's own, in plain JavaScript, so the file
is the same in every browser; they are written for blocks of 4.7 KB, with which the browser's own
`CompressionStream` is no faster, and it has no FLAC. The files are read by pieces, never whole,
and the blocks are shared out among as many workers as the computer has threads, up to 8
(`js/chd-worker.js`); one more puts the file together.

Music in `.mp3` (many discs are kept so) is decoded by `js/mp3.js`, at the moment each block needs
it. It is the page's own too, with only sums and products, which every browser rounds alike, and its
samples are ffmpeg's give or take 1 (of 32768). An encoder adds silence at both ends; LAME notes
how much in the file, and then the track has the disc's exact length. Without that note it cannot
be known, and the track begins 25 ms late, as in a player. `tools/test_mp3.py` checks it.

A `.chd` with larger blocks (what `chdman` makes by itself, as discs are often passed around) is
read by `js/chdread.js` and made again: its map, its tracks and its blocks, opened with the page's
own LZMA (the one of `js/7z.js`), deflate and FLAC, and the error correction of its data sectors
computed again. Every block is checked against its CRC, and the disc is given to `js/chd.js` as
if it were a `.bin`: the new file is the same, byte for byte, as the one made from the disc's
`.cue`. Version 5 of the format (`chdman` since 2012); not one compressed with Zstandard, nor one
that needs a parent.

The file is a little larger than `chdman`'s with all its codecs, as it does not use LZMA, which is
slow to open on the console. What it makes was checked against the discs it was made from, sector
by sector, with libchdr (the reader that emulators use): `tools/make_chd.mjs GAME.cue` runs the
page's code in Node (`tools/make_chd.mjs OTHER.chd GAME.chd` makes a `.chd` again), and
`tools/test_chd.py GAME.cue GAME.chd` compares.

### TIC-80

The TIC-80 core reads carts as the port's `tools/tic_prep.py` writes them: the cart's Lua
compiled to bytecode in the console's format, its data where the core reads it from the flash,
and a cover. It takes `.tic`, `.png` carts and text projects; Fennel and MoonScript are turned
into Lua first by their own compilers (the port's `third_party/`). The page runs it unchanged
with Pyodide's Pillow, on every cart chosen in one run, and returns a `.zip` with
`roms/tic80/` and `covers/tic80/`; a cart it cannot make is named, with the tool's reason.

`tic_prep.py` runs Lua through lupa, which Pyodide lacks. `games/tic80/tools/lupa.py` (from
`tools/lua/`) stands in for it: the calls the tool makes on a `LuaRuntime` (`execute`, `eval`,
`globals()`, calling what they return) are kept as Lua statements and played in one run of
`lua.wasm` -- Lua 5.3.6, the release lupa bundles, built unchanged by `tools/lua/build.py` (as
C++, so that Lua's errors are exceptions: MoonScript's compiler raises and catches them).
The values passed in and out go through files. Every `.tic` comes out identical to the one
`tic_prep.py` writes with lupa on a PC; a cover is a JPEG, and Pyodide's Pillow writes other
bytes for it, as close to the picture. `tools/test_tic.py` checks this in a headless Chromium.

### MS-DOS (DosAT)

Nothing of the port runs here: `js/dos.js` reads the names (in a folder or a `.zip`), tells DOS
programs from Windows ones by their header, picks the program that starts the game (a known game's,
what its `AUTOEXEC.BAT` or its `.BAT` runs, or the likeliest), gives every file an 8.3 name and
writes the `.dos` with DosAT's own keys. The files go into the `.zip` as they are, a part at a time,
so a game with its CD does not have to fit in memory; the names inside a `.cue` follow the new ones.
`js/dosui.js` is the form. The games it knows are in `tools/dosat/known.json`, from the port's
`examples/cfg`; `tools/vendor.py dosat` puts them in `games/dosat/game.json` and checks that the port
still takes these folders and keys. `node tools/test_dos.mjs [FOLDER_OR_ZIP...]` tests it.

### OpenBOR

The OpenBOR core reads a game's `.pak` with its names normalised and an image beside it (`.gnw`):
its pictures already in the engine's form, cut in the pieces the console copies to its flash as
they are needed. The port's `tools/prepare.py` makes both, and the cover, by running other
scripts and two C programs; the page runs it unchanged. `runner.py` runs the scripts it calls in the
same Python (Pyodide has no processes), and the programs are WebAssembly: `openbor_mkimage`, the
engine itself making the image, and `openbor_pakmusic`, for games with Ogg music.

A pack can be hundreds of MB. The page reads only its table of names (`js/openbor.js`), which is
enough to refuse what the console cannot run and to know the games that were tried; the worker
sees the file where it is (Emscripten's WORKERFS), the port's tools read it in parts, `wasi.js`
does not copy the files it is given, and the `.zip` comes back as a Blob. The worker is closed
afterwards, to give its memory back.

The `.pak` and the `.gnw` are the same bytes `prepare.py` writes on a PC, except in a game with
Ogg music: its songs are decoded to the same sound, but not to the same last bit. A cover is a JPEG,
as with TIC-80. `tools/test_openbor.py` checks it.

### Wolfenstein 3D, VVVVVV, Tyrian, Prince of Persia, Flashback and Jazz Jackrabbit

These ports pack the game's data with a Python script (`wf_pack.py`, `vv_pack.py`) that runs a
small native program of the port for the heavy part: `wf_render` (the AdLib music and sounds,
through an OPL emulator, to samples), `vv_render` (pictures, sounds, Ogg music to ADPCM) and
`ty_render` / `pop_render` / `fb_render` (the ports' headless harnesses: OpenTyrian's music
player, SDLPoP's MIDI player and OPL3 emulator, REminiscence's AdLib MIDI driver, in C++) and `jj_render` (OpenJazz, which also bakes the pictures).
Here those programs are built from the port's sources as WebAssembly (`tools/c_tool/build.py`,
with the flags of the port's `tools/build_renderers.sh`; `ty_render` with wasi-libc's emulated
`mmap`, and both harnesses with `tools/c_tool/compat/setjmp.h`, as only the game loop or a
restart jumps, which rendering the music does not do). OpenJazz throws and catches C++
exceptions (a level that does not load is skipped), so `jj_render` is built with wasi-sdk 33's
exception-enabled libc++ and the standard WebAssembly exception handling (`"eh"`): it needs a
browser from 2025 on (Chrome 137, Firefox 131, Safari 18.4), and the page says so otherwise. `runner.py` sends the script's
`subprocess.run` of a `.wasm` to the page, which runs it on the same files. The page offers the
scripts' music options. VVVVVV's pack also holds the port's level tables (`vv_levels.bin`, made
by its `tools/gen_levels.py` from the game's source, as its `make` does) and its font: they must
match the `VVVVVV.bin` in use, so the pack is for the port's release at the commit
`game.json` records. All checked byte for byte against the scripts with the native programs, with
every music option (Tyrian, Prince of Persia, Flashback and Jazz Jackrabbit with real game files; Wolfenstein 3D and VVVVVV with synthetic
data).

### Tomb Raider

The OpenLara port plays GBA-packed levels (`.PKD`). Its `scripts/phd_to_pkd.py` downloads
OpenLara's own packer (C++) from OpenLara's `master`, patches it for Unix and runs it on the
game's `DATA/*.PHD`. Here `tools/phd_packer/prepare.py` runs that very script's
`fetch_sources()` and `write_port_files()`, pinned to one OpenLara commit, and
`tools/phd_packer/build.sh` builds the result as WebAssembly (no Python needed in the page).
The page returns a `.zip` with an `openlara/` folder of `.PKD` files. Not made here: cutscenes
(FMV, which need ffmpeg; the game skips missing ones), `TITLE.SCR` and `TRACKS.AD4` (taken
from OpenLara's GBA data, as the port's README says). Checked byte for byte against the
native packer with the 21 levels of the PC DOS version; it takes about a second. The monthly
check also says when OpenLara's `master` has moved past the pinned commit.

### Another World

The port reads the game's data in place from flash, as one pack made by its
`tools/aw_pack.py` from the PC DOS version's files (`MEMLIST.BIN`, `BANK01`…`BANK0D`). Choose
the files together, or a `.zip` of the game's folder (the page takes the files it needs
from it, at any depth); it makes `AnotherWorld.aw`, to go next to `AnotherWorld.bin`.

### Neo Geo

The Neo Geo core maps a `.gno` straight from flash, so its sprite tiles must be stored
uncompressed (XIP); classic `gngeo --dump` files compress them. The page runs the port's
`tools/make_gno_xip.py` on the dump, without a BIOS baked in (the core takes it from
`/bios/neogeo/`), keeping the name (`maglord.gno` → `maglord.gno`). Unencrypted MAME `.zip`
sets and `.neo` files need no conversion and go to `/roms/neogeo/` as they are; encrypted
sets need the port's `decrypt_neogeo_zip` (C) first, which the page does not do yet.

### Doom

The Doom core plays `.whd` files, made from a game's IWAD by the port's `make convert`:
`wadwide.py` (crops the Unity re-release's widescreen art) and then rp2040-doom's `whd_gen`
(`-no-super-tiny -raw-columns`). The page does both: the first with Pyodide, the second as
WebAssembly. The output name follows the input (`doom2.wad` → `doom2.whd`). An IWAD the
port does not list (by SHA-1, as its `wad_plan.py`) is converted by its first map, E1M1 as
Doom and MAP01 as Doom II, with a warning; a PWAD (a mod) is refused, as `whd_gen` does.
Checked byte for byte against the native `make convert` with the shareware, Doom 1.9 and
Doom II; Plutonia and TNT are refused by `whd_gen` itself, natively too.

`whd_gen.wasm` is built by `tools/whd_gen/build.sh` from rp2040-doom's sources, unchanged,
with `tools/whd_gen/wasm_compat.h` forced in. That header makes the WebAssembly build behave
as the native one where C++ leaves it open: no exceptions in WASI (a `throw` prints and
exits as `main` would), `__builtin_clz(0)` as x86 gives it, and `std::priority_queue` with
libstdc++'s tie order (Huffman codes otherwise come out different, though as short).

### Zelda 3 in more languages

The Zelda 3 port can switch language in its PAUSE/SET menu, with the languages its
`zelda3_assets.dat` holds. Choose the USA ROM **and** translated ROMs together: the page
adds the text and font of each (German, French, French (Canada), English (Europe), and the
romhacking.net Spanish, Polish, Portuguese, Dutch, Swedish and English Redux translations,
each told by its SHA-1, the list the extractor itself has). A translation can also be
added as its patch (`.ips`, `.bps`, `.ups`, or the `.zip` it comes in): the page applies it
to the USA ROM, with and without a copier header, and takes the result if its SHA-1 is in
that list.

### C64 ROMs

`js/c64rom.js`, on its own, without Python: each file's SHA-1 (`crypto.subtle`) and CRC32
against the table of the C64 core's [`docs/roms.md`](https://github.com/julenvitoria/c64-retro-go-sd/blob/main/docs/roms.md)
and `tools/check_roms.py` (BASIC, the KERNALs, the character sets, the 1541 DOS and its
halves; "tested" with the core or known from MAME's lists). For each of `basic.rom`,
`kernal.rom`, `chargen.rom` and `1541.rom` it offers the best one found; a C64C's
251913-01 is cut at 8 KB, and the 1541's lower half (325302-01) joined with an upper one
(901229-xx, -05 first). Its texts, in the 12 languages, are in the file itself; it repaints
when `<html lang>` changes.

### Mega-CD BIOS

`js/mcdbios.js`, the same way: each file's CRC32, as it is and with the bytes of each word
swapped (as the chips' dumps are, MAME's among them), against its table. The names are those of
MAME's list (`mdconsole.cpp`) and of the version each BIOS carries. "tested" is with the core, on
a PC and with games of its region; the ones that work, the bad one that does not start, the
LaserActive's (they stay in their own screen) and those not tried are told apart. The dumps read
from a running console differ from the chip's in two bytes, at 0x72, where the hardware puts a
register: they work the same. One the table does not have is told by its header (`SEGA` at 0x100,
`BOOT` in its name) and named as unknown. A `.7z` goes through `js/archive.js`; the files of a
`.zip` are inflated with `DecompressionStream`. What is offered to save is always in the order the
core reads. The core's README has the same guide:
[Which BIOS](https://github.com/julenvitoria/megacd-retro-go-sd#which-bios).

## When a port changes its extractor

A workflow (`.github/workflows/check-extractors.yml`) checks this once a month with
`tools/check_upstream.py` and opens an issue if a port's extractor no longer matches the
copy in `games/`. Then:

```bash
git -C /path/to/port pull && git -C /path/to/port submodule update --init
tools/vendor.py smw /path/to/smw-retro-go-sd      # or zelda3, neogeo, anotherworld; doom / openlara / wolf3d / vvvvvv / tyrian / prince / flashback / jazz rebuild their .wasm, openbor its two tools, gmr its sndfile.wasm, tic80 its lua.wasm, megacd only checks
git add games && git commit -m "smw: extractor of port vX.Y"
```

## Adding a game

Add it to `GAMES` in `tools/vendor.py` (its folder, its Makefile's command line, the
packages it imports, the SHA-1 it takes and where the file goes on the SD card), run the
tool, and test with `tools/run_local.py`.
