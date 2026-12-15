# How it works

*[Leer en español](how-it-works.es.md) · [Back to the README](../README.md)*

The page runs each port's own extractor, the Python tool its `make` runs, unchanged, with
[Pyodide](https://pyodide.org) (Python compiled for the browser), so the file is the same
one a build of the port makes. Each game's tool is copied into `games/<id>/` from a
given commit of the port (the one its release is built from), which `game.json` records.

## The page's files

- `index.html`, `js/app.js`: the page. `js/patch.js`: IPS / BPS / UPS and .zip, in the browser.
- `js/i18n.js`, `js/lang/*.js`: its 12 languages, as in [gnw-catalog](https://github.com/julenvitoria/gnw-catalog) (browser language first, the choice remembered, English for a missing text). A new language is one file in `js/lang/` and a line in `js/i18n.js`. `worker.js`: runs Pyodide off the page's thread.
- `pyodide/`: Pyodide itself (core + the wheels the games need, about 17 MB), served by this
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

## Per game

### Mega-CD BIOS

There is no extractor: the page only renames the file, by the core's rules (128 KB, `SEGA` at
0x100; known if its CRC32 is in the core's list; the region from byte 0x1F0). The list comes
from the core itself: `tools/megacd_bios.py CORE_DIR` reads `bios_crcs[]` from its
`src/main_megacd.c` and writes it to `games/megacd/game.json`, and `tools/check_upstream.py`
says every month if it has changed. The tested BIOS (`sha1`, `bios.tested`, `bios.md5`) are
written by hand. `tools/check_upstream.py` skips it.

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

### GameMaker Studio 1.x (gmrunner)

gmrunner ships its converter in each release (`gmrunner-tools-vX.Y.Z.zip`).
`tools/gmr_vendor.py vX.Y.Z` copies its files into `games/gmr/tools/` and records the release,
the zip's SHA-256 and each file's in `games/gmr/game.json`. The page runs `gmr_prep.py SOURCE
--out-dir out --json` unchanged, with Pyodide's numpy and Pillow, and returns the pack and its
`.keys` in a `.zip`, or the script's error as it says it.

The script re-encodes music with soundfile, Python's binding of libsndfile, which Pyodide does
not have. `games/gmr/web/soundfile.py` is the part of soundfile 0.14 that `pack.py` uses
(`read`, `info`, `SoundFile` writing Ogg Vorbis), and runs `sf_tool.wasm` for each call through
`runner.py`'s subprocess bridge: `tools/sf_tool/sf_tool.c` built by `tools/sf_tool/build.py`
with libsndfile 1.2.2, libvorbis 1.3.7 and libogg 1.3.5, the versions in PyPI's soundfile
wheels, called as soundfile calls them. The pack matches one made with the real soundfile in
every chunk but the sounds: the WAV effects are the same, Ogg effects decode within 1 LSB, and
the music is an equivalent Vorbis encoding (same frames, about 75 bytes apart in 29 MB, 42-50 dB
from the other encoding: libsndfile gives each Ogg a random serial number, so even two native
runs differ). `wasi.js` gained `fd_tell`, `ftruncate`, `fsync` and the clock for it, and
returns a given file the tool wrote to.

On the computer, `tools/gmr.py` runs the same `gmr_prep.py` with the computer's Python
(`python3 -I`, `TMPDIR` in a folder under `build/` that it removes) and real soundfile, and
shows its report and result; a pack with its music left as Ogg or over 36 MB (soundfile or its
Vorbis missing) ends with status 3, "not ready". It also takes a `.7z` (py7zr).

## When a port changes its extractor

A workflow (`.github/workflows/check-extractors.yml`) checks this once a month with
`tools/check_upstream.py` and opens an issue if a port's extractor no longer matches the
copy in `games/`. Then:

```bash
git -C /path/to/port pull && git -C /path/to/port submodule update --init
tools/vendor.py smw /path/to/smw-retro-go-sd      # or zelda3, neogeo, anotherworld; doom / openlara / wolf3d / vvvvvv / tyrian / prince / flashback / jazz rebuild their .wasm
git add games && git commit -m "smw: extractor of port vX.Y"
```

## Adding a game

Add it to `GAMES` in `tools/vendor.py` (its folder, its Makefile's command line, the
packages it imports, the SHA-1 it takes and where the file goes on the SD card), run the
tool, and test with `tools/run_local.py`.
