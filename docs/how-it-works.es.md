# Cómo funciona

*[Read in English](how-it-works.md) · [Volver al README](../README.es.md)*

La página ejecuta el extractor de cada port, la herramienta en Python que lanza su `make`,
sin modificar, con [Pyodide](https://pyodide.org) (Python compilado para el navegador),
así que el archivo es el mismo que genera una compilación del port. La herramienta de cada
juego se copia en `games/<id>/` desde un commit concreto del port (el de su release),
que queda anotado en `game.json`.

## Los archivos de la página

- `index.html`, `js/app.js`: la página. `js/patch.js`: IPS / BPS / UPS y .zip, en el navegador.
- `js/archive.js`, `js/7z.js`, `js/7z-worker.js`: un `.7z` se convierte en un `.zip` antes que
  nada, así que cualquier juego puede venir en uno. El descompresor es JavaScript puro y conoce
  lo que hace 7-Zip si no se le pide otra cosa: LZMA y LZMA2, con o sin los filtros para
  programas (BCJ, BCJ2) y Delta, o sin comprimir; cada archivo se comprueba con su CRC. El
  `.zip` va sin comprimir: la página lee los archivos donde están. Lo prueba `tools/test_7z.py`.
- `js/scratch.js`: lo que es demasiado grande para la memoria de un móvil (un disco sacado de su
  `.7z`, el `.chd`) se escribe en la carpeta privada que el navegador da a cada web en el disco
  del aparato, y se borra al elegir otra cosa o cerrar la página. Un navegador que no la tenga lo
  guarda en memoria.
- Mientras trabaja, la página pide que la pantalla siga encendida: un móvil la apagaría, y pararía.
- `js/i18n.js`, `js/lang/*.js`: sus 12 idiomas, como en [gnw-catalog](https://github.com/julenvitoria/gnw-catalog)
  (primero el idioma del navegador, la elección se recuerda, inglés para un texto que falte).
  Un idioma nuevo es un archivo en `js/lang/` y una línea en `js/i18n.js`. `worker.js`:
  ejecuta Pyodide fuera del hilo de la página.
- `pyodide/`: el propio Pyodide (el núcleo y los paquetes que usan los juegos, unos 29 MB, de los que solo GameMaker usa los 12 de numpy),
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
- `tools/lua/`: Lua en WebAssembly y el módulo `lupa` sobre él, para la herramienta de
  cartuchos de TIC-80. `tools/test_tic.py PORT`: la ficha de TIC-80 en un Chromium sin ventana
  frente a `tic_prep.py` aquí.
- `tools/openbor/`: las dos herramientas en C del port de OpenBOR en WebAssembly, y los juegos que
  conoce (`known.json`). `tools/test_openbor.py PORT [PAK...]`: la ficha de OpenBOR en un Firefox
  sin ventana frente al `prepare.py` del port aquí, con un juego mínimo hecho para ello o con
  juegos de verdad.
- `tools/sndfile/`: libsndfile en WebAssembly y el módulo `soundfile` sobre él, para el
  empaquetador de GameMaker. `tools/test_gmr.py [JUEGO...]`: la ficha de GameMaker en un
  Chromium sin ventana frente a `gmr_prep.py` aquí; `tools/gmr_fixture.py`: un juego sintético
  para ello.

## Juego por juego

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

### GameMaker Studio 1.x

El core de GameMaker juega packs `.gmr`, que el `tools/gmr_prep.py` del port crea a partir del
juego tal como viene: busca el archivo de datos (`data.win`, `game.droid`…) en el `.zip`, el
`.apk` o el `.exe`, o entre los archivos elegidos, y ejecuta `pack.py` (imágenes a 8 bits,
sonidos a IMA ADPCM, la música a ADPCM o a un Ogg más pequeño según quepa) y `gmkeys.py` (el
archivo `.keys`, los botones de la consola como las teclas que lee el juego). La página ejecuta
esos scripts sin cambios con el numpy y el Pillow de Pyodide, y devuelve el pack y su `.keys`
en un `.zip` con su sitio en la tarjeta (`roms/gmr/`). Los archivos sueltos van en una carpeta
con el nombre del juego (el que lleva el archivo de datos), que da nombre al pack; un archivo
comprimido conserva el suyo.

Algunos juegos tienen sonidos fuera del archivo de datos: la música en `.ogg` sueltos, grupos de
audio en `audiogroup1.dat`… `pack.py` los busca por su nombre en todo lo que recibe, porque pueden
estar en otra carpeta que el archivo de datos (`gamedata/` y `assets/` en PortMaster) o dentro del
`.apk` que viene con el juego, así que una carpeta arrastrada le llega entera; solo lo que hay en la carpeta del archivo de datos se empaqueta
como archivos incluidos del juego. Un sonido que no se encuentra queda mudo en el pack, y la página
lo nombra.

`pack.py` decodifica y codifica Ogg Vorbis con el `soundfile` de Python, que es libsndfile, y
Pyodide no tiene libsndfile. Así que `games/gmr/tools/soundfile.py` (de `tools/sndfile/`) ocupa
su lugar: las mismas llamadas que hace `pack.py` (`read`, `info`, `SoundFile` para escribir),
cada una una ejecución de `sndfile.wasm`, que es libsndfile 1.2.2 con libvorbis 1.3.7 y libogg
1.3.5 (las versiones que traen las wheels de `soundfile`), compiladas sin cambios por
`tools/sndfile/build.py` (su `main.c` hace las llamadas que hace `soundfile`, en su orden). Los
sonidos decodificados coinciden con los de un PC hasta el último bit salvo en un 0,05 % de las
muestras, que difieren en uno: dos compilaciones de libsndfile para PC difieren entre sí lo
mismo (redondeo de coma flotante). Las muestras que pasan del máximo se recortan, cosa que la
lectura int16 de libsndfile no hace con Vorbis: les cambia el signo, un chasquido en un sonido
alto. Por lo demás el pack es el mismo archivo, bloque a bloque,
que crea `gmr_prep.py` en un PC; `tools/test_gmr.py` lo comprueba en un Chromium sin ventana,
con un juego sintético (`tools/gmr_fixture.py`) o con juegos reales.

### Mega-CD / Sega CD

El único juego de aquí sin herramienta de su port: el core lee un disco como un `.cue` con sus
archivos o como un `.chd` (el formato de MAME), pero no tiene memoria para los bloques de 8
sectores que hace `chdman` por su cuenta. Admite bloques de 2, los de `chdman createcd -hs 4896 -c
cdzl,cdfl`, y de esa clase es el archivo que escribe la página. `js/disc.js` lee el `.cue` y busca sus
archivos (sueltos o en un `.zip`), y `js/chd.js` escribe el `.chd`: los sectores de datos con
deflate, sin la corrección de errores que se puede volver a calcular, la música en FLAC, cada
bloque por su cuenta, y el SHA-1 del disco en la cabecera como lo pone `chdman`. Los dos
compresores son propios de la página, en JavaScript puro, así que el archivo sale igual en
cualquier navegador; están escritos para bloques de 4,7 KB, con los que el `CompressionStream` del
navegador no es más rápido, y no tiene FLAC. Los archivos se leen a trozos, nunca enteros, y los
bloques se reparten entre tantos workers como hilos tenga el ordenador, hasta 8
(`js/chd-worker.js`); uno más monta el archivo.

La música en `.mp3` (muchos discos se guardan así) la decodifica `js/mp3.js`, cuando cada bloque la
necesita. También es propio de la página, solo con sumas y productos, que todos los navegadores
redondean igual, y sus muestras son las de ffmpeg, uno arriba o abajo (de 32768). Un codificador
añade silencio en los dos extremos; LAME anota cuánto en el archivo, y entonces la pista tiene la
longitud exacta del disco. Sin esa nota no se puede saber, y la pista empieza 25 ms tarde, como en
un reproductor. Lo prueba `tools/test_mp3.py`.

Un `.chd` con bloques más grandes (el que hace `chdman` por su cuenta, como suelen circular los
discos) lo lee `js/chdread.js` y se rehace: su mapa, sus pistas y sus bloques, abiertos con el
LZMA propio de la página (el de `js/7z.js`), deflate y FLAC, y la corrección de errores de los
sectores de datos calculada de nuevo. Cada bloque se comprueba con su CRC, y el disco se le da a
`js/chd.js` como si fuera un `.bin`: el archivo nuevo es igual, byte a byte, que el que sale del
`.cue` del disco. Versión 5 del formato (`chdman` desde 2012); no uno comprimido con Zstandard ni
uno que necesite un padre.

El archivo ocupa un poco más que el de `chdman` con todos sus códecs, porque no usa LZMA, que la
consola abre despacio. Lo que hace se comprobó contra los discos de los que sale, sector a sector,
con libchdr (el lector que usan los emuladores): `tools/make_chd.mjs JUEGO.cue` ejecuta el código
de la página en Node (`tools/make_chd.mjs OTRO.chd JUEGO.chd` rehace un `.chd`), y
`tools/test_chd.py JUEGO.cue JUEGO.chd` compara.

### TIC-80

El core de TIC-80 lee los cartuchos tal como los escribe el `tools/tic_prep.py` del port: el Lua
del cartucho compilado a bytecode en el formato de la consola, sus datos donde el core los lee
de la flash, y una portada. Admite `.tic`, cartuchos `.png` y proyectos de texto; los de Fennel y
MoonScript se pasan antes a Lua con sus propios compiladores (el `third_party/` del port). La
página lo ejecuta sin cambios con el Pillow de Pyodide, con todos los cartuchos elegidos en una
sola ejecución, y devuelve un `.zip` con `roms/tic80/` y `covers/tic80/`; si alguno no se puede
crear, lo nombra con el motivo que da la herramienta.

`tic_prep.py` ejecuta Lua con lupa, que Pyodide no tiene. `games/tic80/tools/lupa.py` (de
`tools/lua/`) ocupa su lugar: las llamadas que hace la herramienta a un `LuaRuntime`
(`execute`, `eval`, `globals()` y llamar a lo que devuelven) se guardan como sentencias de Lua y
se ejecutan de una vez en `lua.wasm`: Lua 5.3.6, la versión que trae lupa, compilado sin cambios
por `tools/lua/build.py` (como C++, para que los errores de Lua sean excepciones: el compilador
de MoonScript los lanza y los captura). Los valores que entran y salen van por archivos. Cada
`.tic` sale idéntico al que escribe `tic_prep.py` con lupa en un PC; una portada es un JPEG, y el
Pillow de Pyodide escribe otros bytes, igual de cerca de la imagen. `tools/test_tic.py` lo
comprueba en un Chromium sin ventana.

### MS-DOS (DosAT)

Aquí no se ejecuta nada del port: `js/dos.js` lee los nombres (en una carpeta o un `.zip`), distingue
por la cabecera los programas de DOS de los de Windows, elige el que arranca el juego (el de un juego
conocido, el que ejecuta su `AUTOEXEC.BAT` o su `.BAT`, o el más probable), da a cada archivo un
nombre 8.3 y escribe el `.dos` con las opciones de DosAT. Los archivos pasan al `.zip` tal cual, por
partes, así que un juego con su CD no tiene que caber en memoria; los nombres de dentro de un `.cue`
siguen a los nuevos. `js/dosui.js` es el formulario. Los juegos que conoce están en
`tools/dosat/known.json`, sacados de los `examples/cfg` del port; `tools/vendor.py dosat` los pone en
`games/dosat/game.json` y comprueba que el port sigue usando esas carpetas y opciones.
`node tools/test_dos.mjs [CARPETA_O_ZIP...]` lo prueba.

### OpenBOR

El core de OpenBOR lee el `.pak` del juego con sus nombres normalizados y una imagen a su lado
(`.gnw`): sus dibujos ya en la forma del motor, cortada en los trozos que la consola copia a su
flash según hacen falta. El `tools/prepare.py` del port crea las dos cosas, y la portada, ejecutando
otros scripts y dos programas en C; la página lo ejecuta sin cambios. `runner.py` ejecuta los scripts
que llama en el mismo Python (en Pyodide no hay procesos), y los programas son WebAssembly:
`openbor_mkimage`, el propio motor creando la imagen, y `openbor_pakmusic`, para los juegos con
música Ogg.

Un juego puede ocupar cientos de MB. La página lee solo su tabla de nombres (`js/openbor.js`), que
basta para rechazar lo que la consola no puede ejecutar y para conocer los juegos ya probados; el
worker ve el archivo donde está (el WORKERFS de Emscripten), las herramientas del port lo leen por
partes, `wasi.js` no copia los archivos que recibe, y el `.zip` vuelve como un Blob. Al acabar se
cierra el worker, para devolver su memoria.

El `.pak` y el `.gnw` son los mismos bytes que escribe `prepare.py` en un PC, salvo en un juego con
música Ogg: sus canciones suenan igual, pero no coinciden hasta el último bit. Una portada es un JPEG,
como en TIC-80. `tools/test_openbor.py` lo comprueba.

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

### ROM del C64

`js/c64rom.js`, por su cuenta, sin Python: el SHA-1 de cada archivo (`crypto.subtle`) y su
CRC32 contra la tabla de [`docs/roms.es.md`](https://github.com/julenvitoria/c64-retro-go-sd/blob/main/docs/roms.es.md)
y `tools/check_roms.py` del núcleo de C64 (el BASIC, las KERNAL, los juegos de caracteres, el
DOS de la 1541 y sus mitades; «probada» con el núcleo o conocida por las listas de MAME).
Para cada uno de `basic.rom`, `kernal.rom`, `chargen.rom` y `1541.rom` ofrece el mejor que
encuentra; el 251913-01 del C64C se corta en los 8 KB, y la mitad de abajo de la 1541
(325302-01) se une con una de arriba (901229-xx, primero la -05). Sus textos, en los 12
idiomas, van en el propio archivo; se vuelve a pintar cuando cambia `<html lang>`.

### BIOS de Mega-CD

`js/mcdbios.js`, de la misma forma: el CRC32 de cada archivo, tal cual y con los bytes de cada
palabra intercambiados (como están los volcados de los chips, los de MAME entre ellos), contra su
tabla. Los nombres son los de la lista de MAME (`mdconsole.cpp`) y los de la versión que lleva
cada BIOS. «tested» quiere decir probada con el núcleo, en un PC y con juegos de su región; se
distinguen las que funcionan, la mala que no arranca, las de la LaserActive (se quedan en su propia
pantalla) y las que no se han probado. Las que se leyeron de una consola en marcha se diferencian
de las del chip en dos bytes, en 0x72, donde la consola pone un registro: funcionan igual. Una que
no esté en la tabla se reconoce por su cabecera (`SEGA` en 0x100, `BOOT` en su nombre) y se da por
desconocida. Un `.7z` pasa por `js/archive.js`; los archivos de un `.zip` se descomprimen con
`DecompressionStream`. Lo que se ofrece para guardar va siempre en el orden que lee el núcleo. El
README del núcleo tiene la misma guía:
[Qué BIOS poner](https://github.com/julenvitoria/megacd-retro-go-sd/blob/main/README.es.md#qué-bios-poner).

## Cuando un port cambia su extractor

Un workflow (`.github/workflows/check-extractors.yml`) lo comprueba una vez al mes con
`tools/check_upstream.py` y abre un issue si el extractor de un port ya no coincide con la
copia de `games/`. Entonces:

```bash
git -C /ruta/al/port pull && git -C /ruta/al/port submodule update --init
tools/vendor.py smw /ruta/a/smw-retro-go-sd      # o zelda3, neogeo, anotherworld; doom / openlara / wolf3d / vvvvvv / tyrian / prince / flashback / jazz recompilan su .wasm, openbor sus dos herramientas, gmr su sndfile.wasm, tic80 su lua.wasm, megacd solo comprueba
git add games && git commit -m "smw: extractor of port vX.Y"
```

## Añadir un juego

Añádelo a `GAMES` en `tools/vendor.py` (su carpeta, la línea de comandos de su Makefile, los
paquetes que importa, el SHA-1 que admite y dónde va el archivo en la tarjeta SD), ejecuta
la herramienta y pruébalo con `tools/run_local.py`.
