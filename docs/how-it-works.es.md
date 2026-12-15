# Cómo funciona

*[Read in English](how-it-works.md) · [Volver al README](../README.es.md)*

La página ejecuta el extractor de cada port, la herramienta en Python que lanza su `make`,
sin modificar, con [Pyodide](https://pyodide.org) (Python compilado para el navegador),
así que el archivo es el mismo que genera una compilación del port. La herramienta de cada
juego se copia en `games/<id>/` desde un commit concreto del port (el de su release),
que queda anotado en `game.json`.

## Los archivos de la página

- `index.html`, `js/app.js`: la página. `js/patch.js`: IPS / BPS / UPS y .zip, en el navegador.
- `js/i18n.js`, `js/lang/*.js`: sus 12 idiomas, como en [gnw-catalog](https://github.com/julenvitoria/gnw-catalog)
  (primero el idioma del navegador, la elección se recuerda, inglés para un texto que falte).
  Un idioma nuevo es un archivo en `js/lang/` y una línea en `js/i18n.js`. `worker.js`:
  ejecuta Pyodide fuera del hilo de la página.
- `pyodide/`: el propio Pyodide (el núcleo y los paquetes que usan los juegos, unos 17 MB),
  servido desde esta web y no desde un CDN; `tools/fetch_pyodide.py` lo trae de la release de
  Pyodide en GitHub, comprobando el SHA-256 de cada paquete. jsDelivr, misma versión, es solo
  un respaldo.
- `sw.js`: uso sin conexión. La página y los extractores se guardan en la primera visita, y
  Pyodide según se usa: después de una ejecución, la página funciona sin conexión.
- Python empieza a cargarse en cuanto se reconoce una ROM, así que el botón responde rápido.
- `runner.py`: ejecuta una herramienta como lo hace su Makefile; lo comparte `tools/run_local.py`.
- `tools/vendor.py`: copia la herramienta de un port en `games/<id>/` y escribe su manifiesto.
- `wasi.js`: un WASI pequeño para ejecutar en el worker una herramienta de línea de comandos
  compilada a WebAssembly, con sus archivos en memoria (`whd_gen`).
- `tools/whd_gen/`: la compilación a WebAssembly de `whd_gen` (clang 18 + el sysroot de
  wasi-sdk 22, descargado de su release en GitHub).
- `tools/run_local.py ROM [ROM_DE_IDIOMA...]`: lo mismo con el Python de este equipo
  (`pip install -r requirements.txt`), para comparar con lo que genera el `make` del port.

## Juego por juego

### BIOS de Mega-CD

No hay extractor: la página solo cambia el nombre del archivo, con las reglas del core (128 KB,
`SEGA` en 0x100; conocida si su CRC32 está en la lista del core; la región, del byte 0x1F0).
La lista sale del propio core: `tools/megacd_bios.py CARPETA_DEL_CORE` lee `bios_crcs[]` de su
`src/main_megacd.c` y la escribe en `games/megacd/game.json`, y `tools/check_upstream.py`
avisa cada mes si ha cambiado. Las BIOS probadas (`sha1`, `bios.tested`, `bios.md5`) se
escriben a mano. `tools/check_upstream.py` la salta.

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
`make convert` del port: primero `wadwide.py` (recorta los gráficos panorámicos de la reedición de Unity) y después `whd_gen` de rp2040-doom (`-no-super-tiny -raw-columns`), este compilado a
WebAssembly. El nombre de salida sale del de entrada (`doom2.wad` → `doom2.whd`). Un IWAD
que el port no tiene en su lista se convierte según su primer mapa, con un aviso; un PWAD
(un mod) se rechaza. Comprobado byte a byte contra `make convert` con el shareware, Doom 1.9
y Doom II; Plutonia y TNT los rechaza el propio `whd_gen`, también en nativo.

`whd_gen.wasm` lo compila `tools/whd_gen/build.sh` desde el código de rp2040-doom, sin
modificar, forzando `tools/whd_gen/wasm_compat.h`. Esa cabecera hace que la versión
WebAssembly se comporte como la nativa donde C++ lo deja abierto: sin excepciones en WASI (un
`throw` imprime y sale como lo haría `main`), `__builtin_clz(0)` como lo da x86, y
`std::priority_queue` con el orden de empates de libstdc++ (si no, los códigos Huffman salen
distintos, aunque igual de cortos).

### Zelda 3 en más idiomas

El port de Zelda 3 puede cambiar de idioma en su menú PAUSE/SET, con los idiomas que lleve
su `zelda3_assets.dat`. Elige a la vez la ROM USA **y** las ROMs traducidas: la página añade
el texto y la fuente de cada una (alemán, francés, francés de Canadá, inglés europeo, y las
traducciones de romhacking.net al español, polaco, portugués, neerlandés, sueco y English
Redux; cada una reconocida por su SHA-1, la lista que trae el propio extractor). Una
traducción también se puede añadir como parche (`.ips`, `.bps`, `.ups`, o el `.zip` en que
viene): la página lo aplica a la ROM USA, con y sin cabecera de copión, y usa el resultado
si su SHA-1 está en esa lista.

### GameMaker Studio 1.x (gmrunner)

gmrunner trae su conversor en cada release (`gmrunner-tools-vX.Y.Z.zip`).
`tools/gmr_vendor.py vX.Y.Z` copia sus archivos a `games/gmr/tools/` y apunta la release, el
SHA-256 del zip y el de cada archivo en `games/gmr/game.json`. La página ejecuta `gmr_prep.py
ORIGEN --out-dir out --json` sin cambios, con el numpy y el Pillow de Pyodide, y devuelve el
pack y su `.keys` en un `.zip`, o el error del script tal cual lo dice.

El script recomprime la música con soundfile, la librería de Python para libsndfile, que
Pyodide no tiene. `games/gmr/web/soundfile.py` es la parte de soundfile 0.14 que usa `pack.py`
(`read`, `info`, `SoundFile` escribiendo Ogg Vorbis), y en cada llamada ejecuta `sf_tool.wasm`
a través del puente de subprocess de `runner.py`: `tools/sf_tool/sf_tool.c` compilado por
`tools/sf_tool/build.py` con libsndfile 1.2.2, libvorbis 1.3.7 y libogg 1.3.5, las versiones de
las ruedas de soundfile de PyPI, y llamado como lo llama soundfile. El pack coincide con uno
hecho con el soundfile de verdad en todos los bloques salvo los sonidos: los efectos WAV son
iguales, los efectos Ogg se decodifican con 1 LSB de diferencia como mucho, y la música es una
codificación Vorbis equivalente (mismos frames, unos 75 bytes de diferencia en 29 MB, a 42-50 dB
de la otra codificación: libsndfile da a cada Ogg un número de serie aleatorio, así que ni dos
ejecuciones nativas salen iguales). `wasi.js` ganó `fd_tell`, `ftruncate`, `fsync` y el reloj
para ello, y devuelve un archivo dado en el que la herramienta escribió.

En el ordenador, `tools/gmr.py` ejecuta el mismo `gmr_prep.py` con el Python del ordenador
(`python3 -I`, `TMPDIR` en una carpeta bajo `build/` que luego borra) y el soundfile de verdad,
y muestra su informe y su resultado; un pack con la música sin recomprimir o de más de 36 MB
(falta soundfile o su Vorbis) termina con estado 3, «no está listo». También acepta un `.7z`
(py7zr).

## Cuando un port cambia su extractor

Un workflow (`.github/workflows/check-extractors.yml`) lo comprueba una vez al mes con
`tools/check_upstream.py` y abre un issue si el extractor de un port ya no coincide con la
copia de `games/`. Entonces:

```bash
git -C /ruta/al/port pull && git -C /ruta/al/port submodule update --init
tools/vendor.py smw /ruta/a/smw-retro-go-sd      # o zelda3, neogeo, anotherworld; doom / openlara / wolf3d / vvvvvv / tyrian / prince / flashback / jazz recompilan su .wasm
git add games && git commit -m "smw: extractor of port vX.Y"
```

## Añadir un juego

Añádelo a `GAMES` en `tools/vendor.py` (su carpeta, la línea de comandos de su Makefile, los
paquetes que importa, el SHA-1 que admite y dónde va el archivo en la tarjeta SD), ejecuta
la herramienta y pruébalo con `tools/run_local.py`.
