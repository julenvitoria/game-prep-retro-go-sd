# G&W Game Prep · Retro-Go SD

*[Read in English](README.md)*

**Ábrelo: <https://julenvitoria.github.io/game-prep-retro-go-sd/>**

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

### Tomb Raider

El port de OpenLara juega niveles empaquetados para GBA (`.PKD`). Su `scripts/phd_to_pkd.py`
descarga el empaquetador del propio OpenLara (C++) desde su `master`, lo adapta a Unix y lo
ejecuta sobre los `DATA/*.PHD` del juego. Aquí `tools/phd_packer/prepare.py` ejecuta las
mismas `fetch_sources()` y `write_port_files()` de ese script, fijadas a un commit de
OpenLara, y `tools/phd_packer/build.sh` compila el resultado a WebAssembly (la página no
necesita Python). La página devuelve un `.zip` con una carpeta `openlara/` de archivos
`.PKD`. No se crean aquí: las cinemáticas (FMV, necesitan ffmpeg; el juego se salta las que
faltan), `TITLE.SCR` y `TRACKS.AD4` (se sacan de los datos de GBA de OpenLara, como dice el
README del port). Comprobado byte a byte contra el empaquetador nativo con los 21 niveles de
la versión PC DOS; tarda alrededor de un segundo. La comprobación mensual también avisa
cuando el `master` de OpenLara ha avanzado más allá del commit fijado.

### Another World

El port lee los datos del juego directamente desde la flash, como un único paquete que hace
su `tools/aw_pack.py` con los archivos de la versión PC DOS (`MEMLIST.BIN`,
`BANK01`…`BANK0D`). Elige los archivos a la vez, o un `.zip` de la carpeta del juego (la
página coge los que necesita, a cualquier profundidad); crea `AnotherWorld.aw`, que va junto
a `AnotherWorld.bin`.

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

## Cómo usarla

1. Instala el port desde su release (por ejemplo `/homebrews/Super Mario World.bin`).
2. Abre la página y arrastra tu ROM. Reconoce el juego por la huella SHA-1 de la ROM.
3. Pulsa el botón, espera (unos segundos; la primera vez el navegador además descarga
   Python, unos 17 MB) y descarga el archivo. Después de esa primera vez, funciona también
   sin conexión.
4. Cópialo donde indica la página en la tarjeta SD. La ROM no hace falta en la tarjeta.

## Cómo funciona

La página ejecuta el extractor de cada port, la herramienta en Python que lanza su `make`,
sin modificar, con [Pyodide](https://pyodide.org) (Python compilado para el navegador),
así que el archivo es el mismo que genera una compilación del port. La herramienta de cada
juego se copia en `games/<id>/` desde un commit concreto del port (el de su release),
que queda anotado en `game.json`. Los detalles técnicos están en la parte en inglés.

## Créditos y licencia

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
