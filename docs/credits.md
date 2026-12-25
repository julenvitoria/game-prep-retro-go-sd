# Credits and licence

*[Leer en español](credits.es.md) · [Back to the README](../README.md)*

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
The GameMaker scripts (`gmr_prep.py`, `pack.py`, `gmwin.py`, `gmkeys.py`, `disasm.py`) are
gmrunner's (GPL-2.0, `games/gmr/LICENSE.txt`). `games/gmr/tools/sndfile.wasm` is
[libsndfile](https://github.com/libsndfile/libsndfile) (LGPL-2.1, `games/gmr/LICENSE-libsndfile.txt`)
with [libvorbis](https://github.com/xiph/vorbis) and [libogg](https://github.com/xiph/ogg)
(BSD-3-Clause, `games/gmr/LICENSE-vorbis.txt`, `LICENSE-ogg.txt`), unmodified, built by
`tools/sndfile/build.py` from their release tags; it can be rebuilt, or replaced, from those.
`tic_prep.py` and the Fennel, MoonScript and LuLPeg files beside it come from tic80-retro-go-sd
(GPL-2.0, `games/tic80/LICENSE.txt`; Fennel MIT, in its file; MoonScript and LuLPeg MIT,
`games/tic80/LICENSE-moonscript.txt`, `LICENSE-lulpeg.txt`). `games/tic80/tools/lua.wasm` is
[Lua](https://www.lua.org) 5.3.6 (MIT, `games/tic80/LICENSE-lua.txt`), unmodified, built by
`tools/lua/build.py` from its tag.
`prepare.py` and the scripts beside it come from openbor-retro-go-sd (GPL-2.0,
`games/openbor/LICENSE.txt`). `games/openbor/tools/openbor_mkimage.wasm` and `openbor_pakmusic.wasm`
are its C tools (GPL-2.0) with code of [OpenBOR](https://github.com/DCurrent/openbor)
(BSD-3-Clause, `games/openbor/LICENSE-OpenBOR.txt`), [libpng](https://github.com/pnggroup/libpng),
[zlib](https://github.com/madler/zlib), libvorbis and libogg, these four unmodified
(`games/openbor/LICENSE-libraries.txt`), built by `tools/openbor/build.py` from the port at the commit
`games/openbor/game.json` records and from the libraries' release tags.
The SNES extractors are by [snesrev](https://github.com/snesrev) and contributors, adapted by
[sylverb](https://github.com/sylverb) for the Game & Watch, under the MIT licence (each
`games/<id>/LICENSE.txt`). EarthBound's converter comes from Brian Pugh's port (MIT, `games/earthbound/LICENSE.txt`). `games/doom/whd_gen.wasm` is built from
[rp2040-doom](https://github.com/sylverb/rp2040-doom) (GPL-2.0, `games/doom/LICENSE.txt`);
its source is that repository at the commit `games/doom/game.json` records, plus
`tools/whd_gen/`. This page's own code is MIT (`LICENSE`). Its `.chd` writer and reader (`js/chd.js`,
`js/chdread.js`) follow the format of MAME's `chd.cpp`, `huffman.cpp` and `cdrom.cpp` (BSD-3-Clause, Aaron Giles) and the way
libFLAC chooses (BSD-3-Clause, Josh Coalson and the Xiph.Org Foundation), without code of theirs,
and uses MurmurHash3 (Austin Appleby, public domain). Its MP3 decoder (`js/mp3.js`) follows
[minimp3](https://github.com/lieff/minimp3) (lieff, CC0), and its `.7z` one (`js/7z.js`) the LZMA
SDK (Igor Pavlov, public domain). [Pyodide](https://github.com/pyodide/pyodide)
(MPL 2.0) is included unmodified, with Python's standard library (`pyodide/python_stdlib.zip`, PSF License) and three packages built for it, also unmodified: [NumPy](https://numpy.org/) 1.26.4 (BSD-3-Clause), [Pillow](https://python-pillow.org/) 10.2.0 (MIT-CMU / HPND) and [PyYAML](https://pyyaml.org/) 6.0.1 (MIT). The C64 ROMs' list (`js/c64rom.js`) is hashes only, from
VICE's set and MAME's lists; no Commodore ROM is included. Not affiliated with Nintendo, id
Software or Commodore; use games you own.
