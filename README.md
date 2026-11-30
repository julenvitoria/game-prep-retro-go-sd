# G&W Game Prep · Retro-Go SD

**[Open the page](https://julenvitoria.github.io/game-prep-retro-go-sd/)** · [Español](#español)

Some Game & Watch ports for sylverb's Retro-Go SD firmware need a file made from the
original game's ROM or WAD. This page makes it from **your own** file, in your browser: it is
never uploaded, stored or sent anywhere, and no game data is included here.

| Game | Port | ROM it takes | File it makes |
|---|---|---|---|
| Super Mario World | [smw-retro-go-sd](https://github.com/sylverb/smw-retro-go-sd) | Super Mario World (USA) | `/homebrews/smw_assets.dat` |
| The Legend of Zelda: A Link to the Past | [zelda3-retro-go-sd](https://github.com/sylverb/zelda3-retro-go-sd) | A Link to the Past (USA) | `/homebrews/zelda3_assets.dat` |
| Doom / Doom II | [doom-retro-go-sd](https://github.com/sylverb/doom-retro-go-sd) | a Doom IWAD (`doom1.wad`, `doom.wad`, `doom2.wad`…) | `/roms/doom/<name>.whd` |
| Neo Geo | [gngeo-retro-go-sd](https://github.com/sylverb/gngeo-retro-go-sd) | a GnGeo dump (`.gno`, from `gngeo --dump`) | `/roms/neogeo/<name>.gno` |
| Another World | [another-world-gnw](https://github.com/landsat77/another-world-gnw) | the PC DOS version's `MEMLIST.BIN` + `BANK01`…`BANK0D` (together, or a `.zip`) | `/homebrews/AnotherWorld.aw` |
| Tomb Raider (OpenLara) | [openlara-retro-go-sd](https://github.com/sylverb/openlara-retro-go-sd) | Tomb Raider 1 PC levels, `*.PHD` (the `DATA` folder, or a `.zip`) | `/homebrews/openlara/*.PKD` |
| Wolfenstein 3D | [wolf3d-gnw](https://github.com/landsat77/wolf3d-gnw) | the full version's 8 `*.WL6` files (together, or a `.zip`; not the shareware `*.WL1`) | `/homebrews/Wolf3D.wf` |
| VVVVVV | [vvvvvv-gnw](https://github.com/landsat77/vvvvvv-gnw) | the `data.zip` of VVVVVV 2.x, as it is | `/homebrews/VVVVVV.vvv` |
| Tyrian 2.1 | [tyrian-gnw](https://github.com/landsat77/tyrian-gnw) | the freeware `tyrian21.zip`, as it is (or its files) | `/homebrews/Tyrian.ty` |
| Prince of Persia | [prince-of-persia-gnw](https://github.com/landsat77/prince-of-persia-gnw) | the DOS game's files (`PRINCE.DAT`, `KID.DAT`, `LEVELS.DAT`…; together, or a `.zip`) | `/homebrews/PrinceOfPersia.pop` |
| Flashback | [flashback-gnw](https://github.com/landsat77/flashback-gnw) | the DOS game's `DATA` folder (its files, or the game's `.zip`: only its `DATA` folder is taken) | `/homebrews/Flashback.fb` |
| Jazz Jackrabbit | [jazz-jackrabbit-gnw](https://github.com/landsat77/jazz-jackrabbit-gnw) | the DOS game's files (full game, shareware or Holiday Hare; together, or a `.zip`) | `/homebrews/Jazz.jj` |
| EarthBound | [retro-go-sd-earthbound](https://github.com/BrianPugh/retro-go-sd-earthbound) | EarthBound (USA) | `/homebrews/earthbound_assets.dat` |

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
browser from 2025 on (Chrome 137, Firefox 131, Safari 18.4), and the page says so otherwise., and `runner.py` sends the script's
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

## How to use it

1. Install the port from its release (e.g. `/homebrews/Super Mario World.bin`).
2. Open the page and drop your ROM on it. It tells the game from the ROM's SHA-1.
3. Press the button, wait (seconds; the first time the browser also downloads Python,
   about 17 MB) and download the file. After that first time, it also works offline.
4. Copy it where the page says on the SD card. The ROM itself is not needed there.

## How it works

The page runs each port's own extractor, the Python tool its `make` runs, unchanged, with
[Pyodide](https://pyodide.org) (Python compiled for the browser), so the file is the same
one a build of the port makes. Each game's tool is copied into `games/<id>/` from a
given commit of the port (the one its release is built from), which `game.json` records.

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

### When a port changes its extractor

A workflow (`.github/workflows/check-extractors.yml`) checks this once a month with
`tools/check_upstream.py` and opens an issue if a port's extractor no longer matches the
copy in `games/`. Then:

```bash
git -C /path/to/port pull && git -C /path/to/port submodule update --init
tools/vendor.py smw /path/to/smw-retro-go-sd      # or zelda3, neogeo, anotherworld; doom / openlara / wolf3d / vvvvvv / tyrian / prince / flashback / jazz rebuild their .wasm
git add games && git commit -m "smw: extractor of port vX.Y"
```

### Adding a game

Add it to `GAMES` in `tools/vendor.py` (its folder, its Makefile's command line, the
packages it imports, the SHA-1 it takes and where the file goes on the SD card), run the
tool, and test with `tools/run_local.py`.

## Credits and licence

`games/openlara/phd_packer.wasm` is OpenLara's packer by Timur "XProger" Gagiev (BSD-2-Clause,
`games/openlara/LICENSE-OpenLara.txt`) with the port's patches; its source is OpenLara at
the commit `game.json` records plus `tools/phd_packer/`.
Another World's `aw_pack.py` is by landsat77 (its port's licence, `games/anotherworld/LICENSE.txt`).
Wolfenstein 3D's `wf_pack.py` and `wf_render` are by landsat77 (GPL-2.0, `games/wolf3d/LICENSE.txt`);
`wf_render.wasm`'s source is the port at the commit `game.json` records. VVVVVV's `vv_pack.py`,
`vv_render` and font are by landsat77, and `vv_levels.bin` holds level data of VVVVVV by Terry
Cavanagh, under the VVVVVV Source Code License v1.0 (non-commercial; `games/vvvvvv/LICENSE.txt`).
Tyrian's `ty_pack.py` and `ty_render` are landsat77's port of OpenTyrian (GPL-2.0,
`games/tyrian/LICENSE.txt`); Tyrian's data is freeware and not included. Prince of Persia's
`pop_pack.py` and `pop_render` are landsat77's port of SDLPoP (GPL-3.0, `games/prince/LICENSE.txt`).
Flashback's `fb_pack.py` and `fb_render` are landsat77's port of REminiscence (its licence,
`games/flashback/LICENSE.txt`). Jazz Jackrabbit's `jj_pack.py` and `jj_render` are landsat77's
port of OpenJazz with libxmp (`games/jazz/LICENSE.txt`).
The SNES extractors are by [snesrev](https://github.com/snesrev) and contributors, adapted by
[sylverb](https://github.com/sylverb) for the Game & Watch, under the MIT licence (each
`games/<id>/LICENSE.txt`). `games/doom/whd_gen.wasm` is built from
[rp2040-doom](https://github.com/sylverb/rp2040-doom) (GPL-2.0, `games/doom/LICENSE.txt`);
its source is that repository at the commit `games/doom/game.json` records, plus
`tools/whd_gen/`. This page's own code is MIT (`LICENSE`). [Pyodide](https://github.com/pyodide/pyodide)
(MPL 2.0) is included unmodified. Not affiliated with Nintendo or id Software; use games you
own.

---

## Español

**[Abrir la página](https://julenvitoria.github.io/game-prep-retro-go-sd/)**

Algunos ports de la Game & Watch para el firmware Retro-Go SD de sylverb necesitan un
archivo sacado de la ROM o el WAD del juego original. Esta página lo genera a partir de **tu
propio** archivo, en tu navegador: no se sube, guarda ni envía a ningún sitio, y aquí no se
incluye ningún dato de los juegos.

| Juego | Port | ROM que admite | Archivo que genera |
|---|---|---|---|
| Super Mario World | [smw-retro-go-sd](https://github.com/sylverb/smw-retro-go-sd) | Super Mario World (USA) | `/homebrews/smw_assets.dat` |
| The Legend of Zelda: A Link to the Past | [zelda3-retro-go-sd](https://github.com/sylverb/zelda3-retro-go-sd) | A Link to the Past (USA) | `/homebrews/zelda3_assets.dat` |
| Doom / Doom II | [doom-retro-go-sd](https://github.com/sylverb/doom-retro-go-sd) | un IWAD de Doom (`doom1.wad`, `doom.wad`, `doom2.wad`…) | `/roms/doom/<nombre>.whd` |
| Neo Geo | [gngeo-retro-go-sd](https://github.com/sylverb/gngeo-retro-go-sd) | un volcado de GnGeo (`.gno`, de `gngeo --dump`) | `/roms/neogeo/<nombre>.gno` |
| Another World | [another-world-gnw](https://github.com/landsat77/another-world-gnw) | `MEMLIST.BIN` + `BANK01`…`BANK0D` de la versión DOS (a la vez, o en un `.zip`) | `/homebrews/AnotherWorld.aw` |
| Tomb Raider (OpenLara) | [openlara-retro-go-sd](https://github.com/sylverb/openlara-retro-go-sd) | los niveles de Tomb Raider 1 para PC, `*.PHD` (la carpeta `DATA`, o un `.zip`) | `/homebrews/openlara/*.PKD` |
| Wolfenstein 3D | [wolf3d-gnw](https://github.com/landsat77/wolf3d-gnw) | los 8 archivos `*.WL6` de la versión completa (a la vez, o en un `.zip`; la shareware `*.WL1` no vale) | `/homebrews/Wolf3D.wf` |
| VVVVVV | [vvvvvv-gnw](https://github.com/landsat77/vvvvvv-gnw) | el `data.zip` de VVVVVV 2.x, tal cual | `/homebrews/VVVVVV.vvv` |
| Tyrian 2.1 | [tyrian-gnw](https://github.com/landsat77/tyrian-gnw) | el `tyrian21.zip` gratuito, tal cual (o sus archivos) | `/homebrews/Tyrian.ty` |
| Prince of Persia | [prince-of-persia-gnw](https://github.com/landsat77/prince-of-persia-gnw) | los archivos del juego DOS (`PRINCE.DAT`, `KID.DAT`, `LEVELS.DAT`…; a la vez, o en un `.zip`) | `/homebrews/PrinceOfPersia.pop` |
| Flashback | [flashback-gnw](https://github.com/landsat77/flashback-gnw) | la carpeta `DATA` del juego DOS (sus archivos, o el `.zip` del juego: solo se toma su carpeta `DATA`) | `/homebrews/Flashback.fb` |
| Jazz Jackrabbit | [jazz-jackrabbit-gnw](https://github.com/landsat77/jazz-jackrabbit-gnw) | los archivos del juego DOS (completo, shareware o Holiday Hare; a la vez, o en un `.zip`) | `/homebrews/Jazz.jj` |
| EarthBound | [retro-go-sd-earthbound](https://github.com/BrianPugh/retro-go-sd-earthbound) | EarthBound (USA) | `/homebrews/earthbound_assets.dat` |

### EarthBound

El port de Brian Pugh trae su propio conversor: un crate de Rust (`tools/converter`, MIT) que se
compila a un módulo WebAssembly sin importaciones, con una receta que rehace
`earthbound_assets.dat` a partir de la ROM byte a byte y comprueba él mismo el SHA-1 de la ROM y
el SHA-256 del resultado. Esta página ejecuta ese módulo (`processor.js`, la ABI de procesadores
de gwrg-dist-spec, basado en el host del propio port) en lugar de Python.
`.github/workflows/earthbound.yml` lo compila desde la última release del port, con la versión
de Rust que fija su CI, y anota los commits en `games/earthbound/game.json`: el `.dat` tiene que
ir con el `EarthBound.bin` y el `earthbound.ro` de esa misma release. Busca releases nuevas cada
lunes. La página del propio port, https://brianpugh.github.io/retro-go-sd-earthbound/, hace lo
mismo y está enlazada desde la ficha del juego.

### Wolfenstein 3D, VVVVVV, Tyrian, Prince of Persia, Flashback y Jazz Jackrabbit

Estos ports empaquetan los datos con un script de Python (`wf_pack.py`, `vv_pack.py`) que
llama a un pequeño programa nativo del port: `wf_render` (pasa la música y los sonidos AdLib a
muestras), `vv_render` (gráficos, sonidos y la música Ogg a ADPCM) y `ty_render` / `pop_render` / `fb_render` /
`jj_render` (el reproductor de música del propio juego). Jazz Jackrabbit necesita un navegador de
2025 en adelante (Chrome 137, Firefox 131, Safari 18.4). En Prince of Persia, "sin grabar" no quita la música:
la consola la sintetiza en directo, más lento. No se admiten mods ni carpetas de SDLPoP. Aquí esos programas se
compilan a WebAssembly desde el código del port, y la página los ejecuta donde el script
ejecutaría el nativo; el resultado es idéntico byte a byte. Se puede elegir la calidad de la
música, como en los scripts. El pack de VVVVVV lleva además las tablas de niveles del port
(`vv_levels.bin`), que tienen que coincidir con el `VVVVVV.bin`: usa el de la última release.

### Neo Geo

El core de Neo Geo lee el `.gno` directamente desde la flash, así que sus gráficos tienen
que ir sin comprimir (XIP); los `.gno` clásicos de `gngeo --dump` los comprimen. La página
ejecuta sobre el volcado el `tools/make_gno_xip.py` del port, sin meter la BIOS (el core la
toma de `/bios/neogeo/`), y mantiene el nombre. Los `.zip` de MAME sin cifrar y los `.neo` no
necesitan conversión y van tal cual en `/roms/neogeo/`; los juegos cifrados necesitan antes el
`decrypt_neogeo_zip` del port (en C), que la página aún no hace.

### Doom

El core de Doom usa archivos `.whd`, que se generan desde el IWAD del juego igual que con el
`make convert` del port: primero `wadwide.py` y después `whd_gen`, este compilado a
WebAssembly. El nombre de salida sale del de entrada (`doom2.wad` → `doom2.whd`). Un IWAD
que el port no tiene en su lista se convierte según su primer mapa, con un aviso; un PWAD
(un mod) se rechaza. Comprobado byte a byte contra `make convert` con el shareware, Doom 1.9
y Doom II; Plutonia y TNT los rechaza el propio `whd_gen`, también en nativo.

### Zelda 3 en más idiomas

El port de Zelda 3 puede cambiar de idioma en su menú PAUSE/SET, con los idiomas que lleve
su `zelda3_assets.dat`. Elige a la vez la ROM USA **y** las ROMs traducidas: la página añade
el texto y la fuente de cada una (alemán, francés, francés de Canadá, inglés europeo, y las
traducciones de romhacking.net al español, polaco, portugués, neerlandés, sueco y English
Redux; cada una reconocida por su SHA-1, la lista que trae el propio extractor). Una
traducción también se puede añadir como parche (`.ips`, `.bps`, `.ups`, o el `.zip` en que
viene): la página lo aplica a la ROM USA, con y sin cabecera de copión, y usa el resultado
si su SHA-1 está en esa lista.

### Cómo usarla

1. Instala el port desde su release (por ejemplo `/homebrews/Super Mario World.bin`).
2. Abre la página y arrastra tu ROM. Reconoce el juego por la huella SHA-1 de la ROM.
3. Pulsa el botón, espera (unos segundos; la primera vez el navegador además descarga
   Python, unos 17 MB) y descarga el archivo. Después de esa primera vez, funciona también
   sin conexión.
4. Cópialo donde indica la página en la tarjeta SD. La ROM no hace falta en la tarjeta.

### Cómo funciona

La página ejecuta el extractor de cada port, la herramienta en Python que lanza su `make`,
sin modificar, con [Pyodide](https://pyodide.org) (Python compilado para el navegador),
así que el archivo es el mismo que genera una compilación del port. La herramienta de cada
juego se copia en `games/<id>/` desde un commit concreto del port (el de su release),
que queda anotado en `game.json`. Los detalles técnicos están en la parte en inglés.

### Créditos y licencia

Los extractores son de [snesrev](https://github.com/snesrev) y colaboradores, adaptados por
[sylverb](https://github.com/sylverb) para la Game & Watch, con licencia MIT (cada
`games/<id>/LICENSE.txt`). `games/doom/whd_gen.wasm` se compila desde
[rp2040-doom](https://github.com/sylverb/rp2040-doom) (GPL-2.0); su código fuente es ese
repositorio en el commit que indica `games/doom/game.json`, más `tools/whd_gen/`. El código
propio de esta página es MIT (`LICENSE`). Los scripts y programas de Another World,
Wolfenstein 3D, VVVVVV, Tyrian, Prince of Persia, Flashback y Jazz Jackrabbit son de landsat77, con la licencia de cada port; `vv_levels.bin` contiene
datos de niveles de VVVVVV (Terry Cavanagh, VVVVVV Source Code License v1.0, no comercial).
[Pyodide](https://github.com/pyodide/pyodide)
(MPL 2.0) se incluye sin modificar. Sin relación con Nintendo ni id Software; usa juegos de
tu propiedad.
