# Créditos y licencia

*[Read in English](credits.md) · [Volver al README](../README.es.md)*

`games/openlara/phd_packer.wasm` es el empaquetador de OpenLara de Timur "XProger" Gagiev
(BSD-2-Clause, `games/openlara/LICENSE-OpenLara.txt`) con los parches del port; su código
fuente es OpenLara en el commit que indica `game.json`, más `tools/phd_packer/`.
El `aw_pack.py` de Another World es de landsat77 (con la licencia de su port,
`games/anotherworld/LICENSE.txt`). `wf_pack.py` y `wf_render` de Wolfenstein 3D son de
landsat77 (GPL-2.0, `games/wolf3d/LICENSE.txt`); el código de `wf_render.wasm` es el port en
el commit que indica `game.json`. `vv_pack.py`, `vv_render` y la fuente de VVVVVV son de
landsat77, y `vv_levels.bin` contiene datos de niveles de VVVVVV de Terry Cavanagh, con la
VVVVVV Source Code License v1.0 (no comercial; `games/vvvvvv/LICENSE.txt`).
`ty_pack.py` y `ty_render` de Tyrian son el port de OpenTyrian de landsat77 (GPL-2.0,
`games/tyrian/LICENSE.txt`); los datos de Tyrian son gratuitos y no se incluyen.
`pop_pack.py` y `pop_render` de Prince of Persia son el port de SDLPoP de landsat77 (GPL-3.0,
`games/prince/LICENSE.txt`). `fb_pack.py` y `fb_render` de Flashback son el port de
REminiscence de landsat77 (con su licencia, `games/flashback/LICENSE.txt`). `jj_pack.py` y
`jj_render` de Jazz Jackrabbit son el port de OpenJazz con libxmp de landsat77
(`games/jazz/LICENSE.txt`).
Los scripts de GameMaker (`gmr_prep.py`, `pack.py`, `gmwin.py`, `gmkeys.py`, `disasm.py`) son
de gmrunner (GPL-2.0, `games/gmr/LICENSE.txt`). `games/gmr/tools/sndfile.wasm` es
[libsndfile](https://github.com/libsndfile/libsndfile) (LGPL-2.1, `games/gmr/LICENSE-libsndfile.txt`)
con [libvorbis](https://github.com/xiph/vorbis) y [libogg](https://github.com/xiph/ogg)
(BSD-3-Clause, `games/gmr/LICENSE-vorbis.txt`, `LICENSE-ogg.txt`), sin modificar, compilados por
`tools/sndfile/build.py` desde sus tags de release; se pueden recompilar o sustituir a partir de ellos.
`tic_prep.py` y los archivos de Fennel, MoonScript y LuLPeg de su lado vienen de tic80-retro-go-sd
(GPL-2.0, `games/tic80/LICENSE.txt`; Fennel MIT, en su archivo; MoonScript y LuLPeg MIT,
`games/tic80/LICENSE-moonscript.txt`, `LICENSE-lulpeg.txt`). `games/tic80/tools/lua.wasm` es
[Lua](https://www.lua.org) 5.3.6 (MIT, `games/tic80/LICENSE-lua.txt`), sin modificar, compilado por
`tools/lua/build.py` desde su tag.

`prepare.py` y los scripts de su lado vienen de openbor-retro-go-sd (GPL-2.0,
`games/openbor/LICENSE.txt`). `games/openbor/tools/openbor_mkimage.wasm` y `openbor_pakmusic.wasm` son
sus herramientas en C (GPL-2.0) con código de [OpenBOR](https://github.com/DCurrent/openbor)
(BSD-3-Clause, `games/openbor/LICENSE-OpenBOR.txt`), [libpng](https://github.com/pnggroup/libpng),
[zlib](https://github.com/madler/zlib), libvorbis y libogg, estas cuatro sin modificar
(`games/openbor/LICENSE-libraries.txt`), compiladas por `tools/openbor/build.py` desde el port en el commit
que indica `games/openbor/game.json` y desde los tags de release de las bibliotecas.

Los extractores de SNES son de [snesrev](https://github.com/snesrev) y colaboradores,
adaptados por [sylverb](https://github.com/sylverb) para la Game & Watch, con licencia MIT
(cada `games/<id>/LICENSE.txt`). El conversor de EarthBound viene del port de Brian Pugh (MIT, `games/earthbound/LICENSE.txt`).
`games/doom/whd_gen.wasm` se compila desde [rp2040-doom](https://github.com/sylverb/rp2040-doom)
(GPL-2.0, `games/doom/LICENSE.txt`); su código fuente es ese repositorio en el commit que
indica `games/doom/game.json`, más `tools/whd_gen/`. El código propio de esta página es MIT
(`LICENSE`). Lo que escribe y lee los `.chd` (`js/chd.js`, `js/chdread.js`) sigue el formato de `chd.cpp`,
`huffman.cpp` y `cdrom.cpp` de MAME (BSD-3-Clause, Aaron Giles) y la forma de elegir de libFLAC (BSD-3-Clause, Josh Coalson y la
Xiph.Org Foundation), sin código suyo, y usa MurmurHash3 (Austin Appleby, dominio público). El decodificador de MP3 (`js/mp3.js`) sigue a
[minimp3](https://github.com/lieff/minimp3) (lieff, CC0), y el de `.7z` (`js/7z.js`), al LZMA SDK
(Igor Pavlov, dominio público). [Pyodide](https://github.com/pyodide/pyodide) (MPL 2.0) se incluye sin
modificar, con la biblioteca estándar de Python (`pyodide/python_stdlib.zip`, licencia PSF) y tres paquetes hechos para él, también sin modificar: [NumPy](https://numpy.org/) 1.26.4 (BSD-3-Clause), [Pillow](https://python-pillow.org/) 10.2.0 (MIT-CMU / HPND) y [PyYAML](https://pyyaml.org/) 6.0.1 (MIT). La lista de ROM del C64 (`js/c64rom.js`) es solo de hashes, sacados del juego de
VICE y de las listas de MAME; no se incluye ninguna ROM de Commodore. Sin relación con
Nintendo, id Software ni Commodore; usa juegos de tu propiedad.
