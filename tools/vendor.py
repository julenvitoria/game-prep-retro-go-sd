#!/usr/bin/env python3
"""Copy a port's asset extractor into games/<id>/ and write its manifest (game.json).

The page runs these files unchanged, in the browser (Pyodide), so the .dat it makes is the
one `make` makes in the port's own tree. Each game is pinned to the commits it was copied
from: when the port changes its extractor, run this again from a checkout of the new
version and commit the result.

  tools/vendor.py smw    /path/to/smw-retro-go-sd
  tools/vendor.py zelda3 /path/to/zelda3-retro-go-sd
  tools/vendor.py doom   /path/to/doom-retro-go-sd   (also builds whd_gen.wasm; see below)
  tools/vendor.py neogeo /path/to/gngeo-retro-go-sd
  tools/vendor.py anotherworld /path/to/another-world-gnw
  tools/vendor.py openlara /path/to/openlara-retro-go-sd   (builds phd_packer.wasm; OPENLARA_SRC=checkout)
  tools/vendor.py wolf3d /path/to/wolf3d-gnw              (builds wf_render.wasm)
  tools/vendor.py vvvvvv /path/to/vvvvvv-gnw              (builds vv_render.wasm and vv_levels.bin)
  tools/vendor.py tyrian /path/to/tyrian-gnw              (builds ty_render.wasm)
  tools/vendor.py prince /path/to/prince-of-persia-gnw    (builds pop_render.wasm)
  tools/vendor.py flashback /path/to/flashback-gnw        (builds fb_render.wasm)
  tools/vendor.py jazz /path/to/jazz-jackrabbit-gnw       (builds jj_render.wasm, with wasi-sdk 33)
  tools/vendor.py gmr /path/to/gmrunner-retro-go-sd      (builds sndfile.wasm: tools/sndfile/)
  tools/vendor.py tic80 /path/to/tic80-retro-go-sd       (builds lua.wasm: tools/lua/)
  tools/vendor.py openbor /path/to/openbor-retro-go-sd   (builds its two tools: tools/openbor/)
  tools/vendor.py megacd /path/to/megacd-retro-go-sd     (copies nothing: checks what the port asks for)
  tools/vendor.py dosat /path/to/DosAT-retro-go-sd       (the same)

The port checkout needs its submodule (git submodule update --init external/<core>).
"""
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

# What each game takes from its port. 'dir' is the extractor's folder inside the core
# submodule; it is copied whole, but for 'skip', plus the 'extra' files (paths from the core's
# root) that it reads from outside it. 'argv' is what its Makefile runs, from
# inside that folder; 'rom' is the name the ROM is written under there.
GAMES = {
    "smw": {
        "name": "Super Mario World",
        "port": "https://github.com/sylverb/smw-retro-go-sd",
        "core": "external/smw",
        "dir": "assets",
        "skip": [".h"],
        "extra": [],
        "argv": ["restool.py", "-r", "smw.sfc"],
        "rom": "smw.sfc",
        "packages": [],
        "output": "smw_assets.dat",
        "sd_path": "/homebrews/smw_assets.dat",
        "also": ["/homebrews/Super Mario World.bin"],
        # (util.py: SMW_SHA1, the one the tool accepts without -f)
        "sha1": {"6B47BB75D16514B6A476AA0C73A683A2A4C18765": "Super Mario World (USA)"},
    },
    "zelda3": {
        "name": "The Legend of Zelda: A Link to the Past",
        "port": "https://github.com/sylverb/zelda3-retro-go-sd",
        "core": "external/zelda3",
        "dir": "tables",
        "skip": [],
        # files outside its folder it reads (sprite_sheets.py: '../other/3x5_font.png')
        "extra": ["other/3x5_font.png"],
        "argv": ["restool.py", "--extract-from-rom", "-r", "zelda3.sfc"],
        "rom": "zelda3.sfc",
        "packages": ["pillow", "pyyaml"],
        "output": "zelda3_assets.dat",
        "sd_path": "/homebrews/zelda3_assets.dat",
        "also": ["/homebrews/Zelda 3.bin", "/homebrews/zelda3.ro"],
        # (util.py: ZELDA3_SHA1_US, the one the tool accepts for the base build)
        "sha1": {"6D4F10A8B10E10DBE624CB23CF03B88BB8252973": "The Legend of Zelda: A Link to the Past (USA)"},
        # More languages, as the port's README-less tool does them: each translated ROM's
        # text and font first (--extract-dialogue -> dialogue_<l>.txt, font_<l>.png), then the
        # base build with --languages=<l1,l2>. The ROMs it knows are read from util.py's
        # ZELDA3_SHA1 (all but 'us').
        "languages": {
            "table": "ZELDA3_SHA1",
            "argv": ["restool.py", "--extract-dialogue", "-r", "{rom}"],
            "rom": "lang_{code}.sfc",
            "option": "--languages={codes}",
        },
    },
}


# Doom is another kind: no ROM table but any IWAD, and two steps, as `make convert` runs
# them: the port's own wadwide.py (Python, in Pyodide), then rp2040-doom's whd_gen, a C++
# tool, compiled to WebAssembly by tools/whd_gen/build.sh (needs clang + wasm-ld; set
# VENDOR_NO_WASM=1 to keep the whd_gen.wasm already here, e.g. to only compare sources).
WAD_GAMES = {
    "doom": {
        "name": "Doom / Doom II",
        "port": "https://github.com/sylverb/doom-retro-go-sd",
        "core": "rp2040-doom",
        "script": "scripts/build/wadwide.py",
        "plan": "scripts/build/wad_plan.py",
        "flags": ["-no-super-tiny", "-raw-columns"],
        "sd_dir": "/roms/doom/",
        "also": ["/cores/doom.bin"],
        # IWADs the port's list lacks, converted here and checked on the console: added to it,
        # so the page does not warn about them
        "tested": {
            "7742089B4468A736CADB659A7DECA3320FE6DCBD": "DOOM 1.9",
            "7EC7652FCFCE8DDC6E801839291F0E28EF1D5AE7": "DOOM II 1.9",
        },
        "sources": ["src/whd_gen/whd_gen.cpp", "src/whd_gen/mus2seq.cpp", "src/whd_gen/huff.cpp",
                    "src/whd_gen/lodepng.cpp", "src/whd_gen/compress_mus.cpp", "src/whd_gen/wad.cpp",
                    "src/tiny_huff.c", "src/musx_decoder.c", "src/image_decoder.c", "src/adpcm-xq/adpcm-lib.c"],
    },
}


def vendor_wad(gid, port):
    import hashlib
    import re
    g = WAD_GAMES[gid]
    core = os.path.join(port, g["core"])
    if not os.path.isdir(os.path.join(core, "src", "whd_gen")):
        sys.exit(f"{core}: no src/whd_gen (git submodule update --init {g['core']} ?)")
    mk = open(os.path.join(port, "Makefile")).read()
    if "WHDFLAGS := -no-super-tiny" not in mk or "RAW_COLUMNS ?= 1" not in mk or "wadwide.py" not in mk:
        sys.exit(f"{gid}: the port's `make convert` changed (WHDFLAGS / RAW_COLUMNS / wadwide.py): check it")
    # WADs the port knows: "sha1": ("variant", "out", "description")
    plan = open(os.path.join(port, g["plan"])).read()
    known = {h.upper(): desc for h, desc in re.findall(r'"([0-9a-f]{40})":\s*\("[^"]*",\s*"[^"]*",\s*"([^"]*)"\)', plan)}
    if not known:
        sys.exit(f"{gid}: no SHA-1 table found in {g['plan']}")
    for h, desc in g.get("tested", {}).items():
        known.setdefault(h, desc)

    dst = os.path.join(ROOT, "games", gid)
    old_wasm = os.path.join(dst, "whd_gen.wasm")
    keep = open(old_wasm, "rb").read() if os.environ.get("VENDOR_NO_WASM") and os.path.exists(old_wasm) else None
    shutil.rmtree(dst, ignore_errors=True)
    os.makedirs(os.path.join(dst, "scripts"))
    shutil.copy2(os.path.join(port, g["script"]), os.path.join(dst, "scripts", "wadwide.py"))
    if keep is not None:
        open(os.path.join(dst, "whd_gen.wasm"), "wb").write(keep)
    elif not os.environ.get("VENDOR_NO_WASM"):
        subprocess.check_call([os.path.join(HERE, "whd_gen", "build.sh"), core, os.path.join(dst, "whd_gen.wasm")])
    for n in os.listdir(core):
        if n.upper().startswith(("LICENSE", "COPYING")):
            shutil.copy2(os.path.join(core, n), os.path.join(dst, "LICENSE.txt"))
            break
    digest = hashlib.sha256()
    for f in g["sources"] + ["src/whddata.h", "src/tiny_huff.h"]:
        digest.update(open(os.path.join(core, f), "rb").read())

    manifest = {
        "id": gid,
        "kind": "wad",
        "name": g["name"],
        "port": g["port"],
        "port_commit": git(port, "rev-parse", "HEAD"),
        "core_repo": git(core, "remote", "get-url", "origin"),
        "core_commit": git(core, "rev-parse", "HEAD"),
        "magic": "IWAD",
        "sha1": known,
        "maps": {"E1M1": "Doom", "MAP01": "Doom II"},
        "packages": [],
        "cwd": "scripts",
        "dirs": ["scripts"],
        "files": ["scripts/wadwide.py"],
        "input": "in.wad",
        "steps": [
            {"python": ["wadwide.py", "in.wad", "cropped.wad"]},
            {"wasm": "whd_gen.wasm", "args": ["/cropped.wad", "/out.whd"] + g["flags"], "out": "out.whd"},
        ],
        "output": "{stem}.whd",
        "sd_path": g["sd_dir"] + "{stem}.whd",
        "also": g["also"],
        # the page's texts for this kind of file (keys of js/lang/*.js)
        "ui": {"button": "generateWad", "reading": "readingWad", "working": "converting",
               "romStep": "stepWad", "coreStep": "stepCore", "any": "doomAny", "other": "doomOther"},
        "whd_gen_sources_sha256": digest.hexdigest(),
    }
    with open(os.path.join(dst, "game.json"), "w") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    return manifest


def git(path, *args):
    return subprocess.check_output(["git", "-C", path, *args], text=True).strip()


# Neo Geo: a GnGeo dump (.gno, from `gngeo --dump`) made XIP-safe by the port's own
# make_gno_xip.py (sprite tiles uncompressed), as its README says. No BIOS baked in: the
# core takes it from /bios/neogeo. Plain MAME .zip / .neo files need no conversion.
FILE_GAMES = {
    "neogeo": {
        "port": "https://github.com/sylverb/gngeo-retro-go-sd",
        "script": "tools/make_gno_xip.py",
        "readme_has": ["make_gno_xip.py", "/roms/neogeo/"],
        "manifest": {
            "kind": "gno",
            "name": "Neo Geo (GnGeo)",
            "magic": "gnodmpv1",
            "input": "in.gno",
            "steps": [{"python": ["make_gno_xip.py", "in.gno", "-o", "out.gno"], "out": "out.gno"}],
            "output": "{stem}.gno",
            "sd_path": "/roms/neogeo/{stem}.gno",
            "also": ["/cores/gngeo.bin", "/cores/gngeo.ro"],
            "ui": {"button": "generateGno", "reading": "readingGno", "working": "convertingGno",
                   "romStep": "stepGno", "coreStep": "stepCoreNeo", "any": "gnoAny", "other": "gnoOther"},
        },
    },
    # Another World: the PC DOS version's files (MEMLIST.BIN, BANK01..BANK0D), chosen together
    # or in a .zip, packed by the port's aw_pack.py into the AnotherWorld.aw next to its .bin.
    "anotherworld": {
        "port": "https://github.com/landsat77/another-world-gnw",
        "script": "tools/aw_pack.py",
        "readme_has": ["aw_pack.py AnotherWorld.aw", "/homebrews/AnotherWorld.aw", "MEMLIST.BIN"],
        "manifest": {
            "kind": "folder",
            "name": "Another World",
            "folder": {"dir": "game", "needs": "MEMLIST.BIN", "takes": "^(MEMLIST\\.BIN|BANK[0-9A-F]{2})$"},
            "steps": [{"python": ["aw_pack.py", "AnotherWorld.aw", "game"], "out": "AnotherWorld.aw"}],
            "output": "AnotherWorld.aw",
            "sd_path": "/homebrews/AnotherWorld.aw",
            "also": ["/homebrews/AnotherWorld.bin"],
            "ui": {"button": "generateAw", "reading": "readingAw", "working": "packingAw",
                   "romStep": "stepAw", "any": "awAny", "other": "awOther"},
        },
    },
    # Tomb Raider (OpenLara): TR1 PC levels (*.PHD) -> GBA packs (*.PKD), by OpenLara's own
    # packer (C++), which the port's phd_to_pkd.py downloads from OpenLara's master, patches for
    # Unix and builds. Here tools/phd_packer/ does the same at one pinned OpenLara commit, for
    # WebAssembly (set OPENLARA_SRC to a checkout of it to build without downloading).
    "openlara": {
        "port": "https://github.com/sylverb/openlara-retro-go-sd",
        "script": "scripts/phd_to_pkd.py",
        "readme_has": ["phd_to_pkd.py", "/homebrews/openlara/", ".PKD"],
        "copy_script": False,
        "wasm": {"name": "phd_packer.wasm", "build": "phd_packer/build.sh",
                 "repo": "https://github.com/XProger/OpenLara", "commit": "3b268ca4bf986c380f44a26ffd9218bf6d376249",
                 "env": "OPENLARA_SRC"},
        "manifest": {
            "kind": "folder",
            "name": "Tomb Raider (OpenLara)",
            "folder": {"dir": "TR1_PC/DATA", "needsAny": ["TITLE.PHD", "LEVEL1.PHD"], "takes": "^[A-Z0-9]+\\.PHD$",
                       "upper": True},
            "steps": [{"wasm": "phd_packer.wasm", "args": ["gba", "out"], "inputs": "all",
                       "outs": "^out/[A-Z0-9]+\\.PKD$", "zipDir": "openlara"}],
            "output": "openlara-pkd.zip",
            "sd_path": "/homebrews/openlara/",
            "also": ["/homebrews/OpenLara.bin"],
            # (not master: since 2026-12-26 its TRACKS.AD4 is in a newer format, noise in the port,
            # whose src/platform/gnw/sound.cpp decodes the one before)
            "extra_files": {"TITLE.SCR / TRACKS.AD4": "https://github.com/XProger/OpenLara/tree/3b268ca4bf986c380f44a26ffd9218bf6d376249/src/platform/gba/data"},
            "ui": {"button": "generateTr", "reading": "readingTr", "working": "packingTr", "copyStep": "stepUnzip",
                   "romStep": "stepTr", "coreStep": "stepCoreTr", "any": "trAny", "other": "trOther", "label": "trLabel",
                   "needs": "trNeeds"},
        },
    },
    # Wolfenstein 3D: the full version's *.WL6 (Steam, GOG, CD), packed by the port's wf_pack.py
    # into the Wolf3D.wf next to its .bin. wf_pack.py runs wf_render (the AdLib music and sounds
    # to samples); here that program is built for WebAssembly and the page runs it instead.
    "wolf3d": {
        "port": "https://github.com/landsat77/wolf3d-gnw",
        "script": "tools/wf_pack.py",
        "readme_has": ["wf_pack.py Wolf3D.wf", "/homebrews/Wolf3D.wf", "*.WL6"],
        "renderer": {"name": "wf_render.wasm", "build": "tools/build_renderers.sh",
                     "groups": [{"flags": ["-O2", "-std=gnu11", "-DGNW", "-w"],
                                 "sources": ["tools/render/wf_render.c", "tools/render/opl.c"]}],
                     "check": ["-O2 -std=gnu11 -DGNW -w", "tools/render/wf_render.c tools/render/opl.c -lm"]},
        "manifest": {
            "kind": "folder",
            "name": "Wolfenstein 3D",
            "folder": {"dir": "game", "needs": "VSWAP.WL6",
                       "takes": "^(AUDIOHED|AUDIOT|GAMEMAPS|MAPHEAD|VGADICT|VGAHEAD|VGAGRAPH|VSWAP)\\.WL[16]$"},
            "steps": [{"python": ["wf_pack.py", "Wolf3D.wf", "game", "--renderer", "wf_render.wasm"],
                       "tools": ["wf_render.wasm"], "out": "Wolf3D.wf"}],
            "options": [{"id": "music", "label": "wfMusic", "default": "adpcm11", "choices": [
                {"id": "adpcm11", "args": []},
                {"id": "adpcm22", "args": ["--music-rate", "22050"]},
                {"id": "pcm22", "args": ["--music-rate", "22050", "--music-codec", "pcm"]},
                {"id": "none", "args": ["--no-music"]}]}],
            "output": "Wolf3D.wf",
            "sd_path": "/homebrews/Wolf3D.wf",
            "also": ["/homebrews/Wolf3D.bin"],
            "ui": {"button": "generateWf", "reading": "readingWf", "working": "packingWf",
                   "romStep": "stepWf", "any": "wfAny", "label": "wfLabel", "needs": "wfNeeds"},
        },
    },
    # VVVVVV: the data.zip of VVVVVV 2.x, as it comes (Steam, GOG, itch.io, Make and Play),
    # packed by the port's vv_pack.py into the VVVVVV.vvv next to its .bin, with the level
    # tables of the port's release (vv_levels.bin, made by its tools/gen_levels.py from the game's
    # source) and its font. vv_render (pictures, sounds, music) runs as WebAssembly.
    "vvvvvv": {
        "port": "https://github.com/landsat77/vvvvvv-gnw",
        "script": "tools/vv_pack.py",
        "readme_has": ["vv_pack.py VVVVVV.vvv", "/homebrews/VVVVVV.vvv", "data.zip"],
        "license": "LICENSE.md",
        "renderer": {"name": "vv_render.wasm", "build": "tools/build_renderers.sh",
                     "groups": [{"flags": ["-O2", "-ffp-contract=off", "-w"], "sources": ["tools/render/vv_render.c"]}],
                     "check": ["-O2 -ffp-contract=off -w -s tools/render/vv_render.c -lm"]},
        "copy": ["tools/assets/font.png", "tools/assets/font.fontmeta"],
        "levels": {"tool": "tools/gen_levels.py", "list": "src/vvvvvv/sources.mk", "var": "VV_GEN_FILES",
                   "dir": "src/vvvvvv", "out": "tools/vv_levels.bin"},
        "manifest": {
            "kind": "zip",
            "name": "VVVVVV",
            "zip": {"dir": "game", "as": "data.zip",
                    "needs": ["graphics/tiles.png", "graphics/sprites.png", "sounds/jump.wav", "vvvvvvmusic.vvv"]},
            "steps": [{"python": ["vv_pack.py", "VVVVVV.vvv", "game/data.zip", "--renderer", "vv_render.wasm"],
                       "tools": ["vv_render.wasm"], "out": "VVVVVV.vvv"}],
            "options": [{"id": "music", "label": "vvMusic", "default": "32000", "choices": [
                {"id": "32000", "args": ["--music", "32000"]},
                {"id": "22050", "args": ["--music", "22050"]},
                {"id": "11025", "args": ["--music", "11025"]},
                {"id": "ogg", "args": ["--music", "ogg"]},
                {"id": "none", "args": ["--music", "none"]}]}],
            "output": "VVVVVV.vvv",
            "sd_path": "/homebrews/VVVVVV.vvv",
            "also": ["/homebrews/VVVVVV.bin"],
            "ui": {"button": "generateVv", "reading": "readingVv", "working": "packingVv",
                   "romStep": "stepVv", "any": "vvAny", "label": "vvLabel", "needs": "vvNeeds"},
        },
    },
    # Flashback: the DOS game's DATA folder, packed by the port's fb_pack.py into the
    # Flashback.fb next to its .bin. fb_render is the port's headless harness (REminiscence, C++,
    # with its AdLib MIDI driver) as WebAssembly, with wasi-libc's emulated mmap for its pack.
    "flashback": {
        "port": "https://github.com/landsat77/flashback-gnw",
        "script": "tools/fb_pack.py",
        "readme_has": ["fb_pack.py Flashback.fb", "/homebrews/Flashback.fb", "DATA"],
        "renderer": {"name": "fb_render.wasm", "build": "tools/build_renderers.sh", "cxx": True,
                     "groups": [
                         {"flags": ["-O2", "-std=gnu++11", "-DGNW", "-DNDEBUG", "-DUSE_MIDI_DRIVER", "-w",
                                    "-fno-exceptions", "-fno-rtti", "-Isrc/port", "-Isrc/rs",
                                    "-include", "src/port/gnw_fb_glue.h"],
                          "mk": {"file": "src/rs/sources.mk", "vars": ["RS_FILES"], "prefix": "src/rs/"},
                          "sources": ["src/port/fb_core.cpp", "src/port/fb_cxx.cpp"]},
                         {"flags": ["-O2", "-std=gnu11", "-DGNW", "-w", "-Isrc/port", "-Isrc/rs", "-D_WASI_EMULATED_MMAN"],
                          "sources": ["src/port/fb_alloc.c", "src/port/fb_pack.c", "src/port/fb_libc.c",
                                      "src/port/fb_music.c", "harness/fb_host.c"]}],
                     "link": ["-lwasi-emulated-mman"],
                     "check": ["RS_DEFS=$(sed -n 's/^RS_DEFS = //p' src/rs/sources.mk)",
                               "-O2 -std=gnu++11 -DGNW $RS_DEFS -w -fno-exceptions -fno-rtti \\",
                               "-Isrc/port -Isrc/rs -include src/port/gnw_fb_glue.h -c",
                               "for f in src/port/fb_core.cpp src/port/fb_cxx.cpp; do",
                               "for f in src/port/fb_alloc.c src/port/fb_pack.c src/port/fb_libc.c src/port/fb_music.c harness/fb_host.c; do",
                               '-O2 -std=gnu11 -DGNW $EXTRA_CFLAGS -w -Isrc/port -Isrc/rs -c "$f"'],
                     "check_files": {"src/rs/sources.mk": ["RS_DEFS = -DNDEBUG -DUSE_MIDI_DRIVER\n"]}},
        "manifest": {
            "kind": "folder",
            "name": "Flashback",
            # every file of the DATA folder (in a .zip, of the folder named DATA only)
            "folder": {"dir": "game", "needs": "LEVEL1.MAP", "quiet": True, "inside": "DATA",
                       "takes": "^[^/]+$"},
            "steps": [{"python": ["fb_pack.py", "Flashback.fb", "game", "--renderer", "fb_render.wasm"],
                       "tools": ["fb_render.wasm"], "out": "Flashback.fb"}],
            "options": [{"id": "music", "label": "wfMusic", "default": "pcm11", "choices": [
                {"id": "pcm11", "args": [], "text": "fbMusic_pcm11"},
                {"id": "pcm22", "args": ["--music-rate", "22050"], "text": "fbMusic_pcm22"},
                {"id": "adpcm11", "args": ["--music-codec", "adpcm"], "text": "fbMusic_adpcm11"},
                {"id": "adpcm22", "args": ["--music-rate", "22050", "--music-codec", "adpcm"], "text": "fbMusic_adpcm22"},
                {"id": "none", "args": ["--no-music"], "text": "fbMusic_none"}]}],
            "output": "Flashback.fb",
            "sd_path": "/homebrews/Flashback.fb",
            "also": ["/homebrews/Flashback.bin"],
            "ui": {"button": "generateFb", "reading": "readingWf", "working": "packingFb",
                   "romStep": "stepFb", "any": "fbAny", "label": "fbLabel"},
        },
    },
    # Jazz Jackrabbit: the DOS game's files (full game, shareware or Holiday Hare), packed by the
    # port's jj_pack.py into the Jazz.jj next to its .bin. jj_render is the port's headless harness
    # (OpenJazz, C++, with libxmp): it bakes the pictures and renders the music. OpenJazz throws and
    # catches C++ exceptions (a level that does not load is skipped), so it is built with them
    # (wasi-sdk 33, standard WebAssembly exception handling).
    "jazz": {
        "port": "https://github.com/landsat77/jazz-jackrabbit-gnw",
        "script": "tools/jj_pack.py",
        "readme_has": ["jj_pack.py Jazz.jj", "/homebrews/Jazz.jj", "PANEL.000"],
        "renderer": {"name": "jj_render.wasm", "build": "tools/build_renderers.sh", "cxx": True, "eh": True,
                     "groups": [
                         {"flags": ["-O2", "-std=gnu++14", "-DGNW", "-DNDEBUG", "-DPORTABLE", "-DOJ_SDL1=1", "-DOJ_SDL2=0",
                                    "-DOJ_SDL3=0", "-DMINIZ_NO_ARCHIVE_APIS", "-w", "-fno-rtti", "-Isrc/port", "-Isrc/port/sdl", "-Isrc/oj", "-Isrc/ext/xmp", "-Isrc/ext/miniz", "-Isrc/ext/stb",
                                    "-include", "src/port/gnw_jj_glue.h"],
                          "mk": {"file": "src/oj/sources.mk", "vars": ["OJ_FILES"], "prefix": "src/oj/"},
                          "sources": ["src/port/jj_core.cpp", "src/port/jj_sdl.cpp", "src/port/jj_cxx.cpp",
                                      "src/port/jj_sound.cpp", "src/port/jj_render.cpp", "src/port/jj_state.cpp"]},
                         {"flags": ["-O2", "-std=gnu11", "-DGNW", "-DLIBXMP_CORE_PLAYER", "-DLIBXMP_CORE_DISABLE_IT",
                                    "-DLIBXMP_STATIC", "-DHAVE_POWF", "-DMINIZ_NO_ARCHIVE_APIS", "-w", "-Isrc/port", "-Isrc/port/sdl", "-Isrc/oj", "-Isrc/ext/xmp", "-Isrc/ext/miniz", "-Isrc/ext/stb"],
                          "mk": {"file": "src/oj/sources.mk", "vars": ["XMP_FILES", "EXT_FILES"], "prefix": "src/ext/"},
                          "sources": []},
                         {"flags": ["-O2", "-std=gnu11", "-DGNW", "-w", "-Isrc/port", "-Isrc/port/sdl", "-Isrc/oj", "-Isrc/ext/xmp", "-Isrc/ext/miniz", "-Isrc/ext/stb", "-D_WASI_EMULATED_MMAN"],
                          "sources": ["src/port/jj_alloc.c", "src/port/jj_pack.c", "src/port/jj_file.c",
                                      "src/port/jj_bake.c", "src/port/jj_music.c", "harness/jj_host.c"]}],
                     "link": ["-lwasi-emulated-mman"],
                     "check": ['INC="-Isrc/port -Isrc/port/sdl -Isrc/oj -Isrc/ext/xmp -Isrc/ext/miniz -Isrc/ext/stb"',
                               "-O2 -std=gnu++14 -DGNW $OJ_DEFS $EXT_DEFS -w -fno-rtti \\",
                               "$INC -include src/port/gnw_jj_glue.h -c",
                               "for f in jj_core.cpp jj_sdl.cpp jj_cxx.cpp jj_sound.cpp jj_render.cpp jj_state.cpp; do",
                               "for f in $XMP_FILES $EXT_FILES; do",
                               '-O2 -std=gnu11 -DGNW $XMP_DEFS $EXT_DEFS -w $INC -c "src/ext/$f"',
                               "for f in src/port/jj_alloc.c src/port/jj_pack.c src/port/jj_file.c src/port/jj_bake.c src/port/jj_music.c harness/jj_host.c; do",
                               '-O2 -std=gnu11 -DGNW -w $INC -c "$f"'],
                     "check_files": {"src/oj/sources.mk": ["OJ_DEFS = -DNDEBUG -DPORTABLE -DOJ_SDL1=1 -DOJ_SDL2=0 -DOJ_SDL3=0\n",
                                                           "XMP_DEFS = -DLIBXMP_CORE_PLAYER -DLIBXMP_CORE_DISABLE_IT -DLIBXMP_STATIC -DHAVE_POWF\n",
                                                           "EXT_DEFS = -DMINIZ_NO_ARCHIVE_APIS\n"]}},
        "manifest": {
            "kind": "folder",
            "name": "Jazz Jackrabbit",
            "folder": {"dir": "game", "needs": "PANEL.000", "quiet": True, "takes": "^[^/]+$"},
            "steps": [{"python": ["jj_pack.py", "Jazz.jj", "game", "--renderer", "jj_render.wasm"],
                       "tools": ["jj_render.wasm"], "out": "Jazz.jj"}],
            "options": [{"id": "music", "label": "wfMusic", "default": "adpcm11", "choices": [
                {"id": "adpcm11", "args": [], "text": "jjMusic_adpcm11"},
                {"id": "adpcm22", "args": ["--music-rate", "22050"], "text": "jjMusic_adpcm22"},
                {"id": "pcm22", "args": ["--music-rate", "22050", "--music-codec", "pcm"], "text": "jjMusic_pcm22"},
                {"id": "none", "args": ["--no-music"], "text": "jjMusic_none"}]}],
            "output": "Jazz.jj",
            "sd_path": "/homebrews/Jazz.jj",
            "also": ["/homebrews/Jazz.bin"],
            "ui": {"button": "generateJj", "reading": "readingWf", "working": "packingJj",
                   "romStep": "stepJj", "any": "jjAny", "label": "jjLabel"},
        },
    },
    # Prince of Persia: the DOS game's folder (PRINCE.DAT, KID.DAT, ...), packed by the port's
    # pop_pack.py into the PrinceOfPersia.pop next to its .bin. pop_render is the port's headless
    # harness (SDLPoP's MIDI player and OPL3 emulator) as WebAssembly, without setjmp (only a
    # game restart jumps, which rendering the music does not do). SDLPoP data folders and mods
    # (several folders) are not taken here: the DOS game's own files only.
    "prince": {
        "port": "https://github.com/landsat77/prince-of-persia-gnw",
        "script": "tools/pop_pack.py",
        "readme_has": ["pop_pack.py PrinceOfPersia.pop", "/homebrews/PrinceOfPersia.pop", "PRINCE.DAT"],
        "renderer": {"name": "pop_render.wasm", "build": "tools/build_renderers.sh",
                     "groups": [
                         {"flags": ["-O2", "-std=gnu11", "-DGNW", "-w", "-Isrc/port/sdl", "-Isrc/port", "-Isrc/sdlpop",
                                    "-include", "src/port/gnw_pop_glue.h"],
                          "sources": ["src/sdlpop/data.c", "src/sdlpop/seg000.c", "src/sdlpop/seg001.c",
                                      "src/sdlpop/seg002.c", "src/sdlpop/seg003.c", "src/sdlpop/seg004.c",
                                      "src/sdlpop/seg005.c", "src/sdlpop/seg006.c", "src/sdlpop/seg007.c",
                                      "src/sdlpop/seg008.c", "src/sdlpop/seg009.c", "src/sdlpop/seqtbl.c",
                                      "src/sdlpop/options.c", "src/sdlpop/midi.c", "src/sdlpop/opl3.c",
                                      "src/port/pop_core.c"]},
                         {"flags": ["-O2", "-std=gnu11", "-DGNW", "-w", "-Isrc/port/sdl", "-Isrc/port", "-Isrc/sdlpop"],
                          "sources": ["src/port/pop_sdl.c", "src/port/pop_alloc.c", "src/port/pop_pack.c",
                                      "src/port/gnw_music.c", "src/port/pop_file.c", "harness/pop_host.c"]}],
                     "check": ['SRC="src/sdlpop/data.c src/sdlpop/seg000.c src/sdlpop/seg001.c src/sdlpop/seg002.c \\',
                               'src/sdlpop/seg003.c src/sdlpop/seg004.c src/sdlpop/seg005.c src/sdlpop/seg006.c \\',
                               'src/sdlpop/seg007.c src/sdlpop/seg008.c src/sdlpop/seg009.c src/sdlpop/seqtbl.c \\',
                               'src/sdlpop/options.c src/sdlpop/midi.c src/sdlpop/opl3.c src/port/pop_core.c"',
                               'PORT="src/port/pop_sdl.c src/port/pop_alloc.c src/port/pop_pack.c src/port/gnw_music.c \\',
                               'src/port/pop_file.c harness/pop_host.c"',
                               "-O2 -std=gnu11 -DGNW -w -Isrc/port/sdl -Isrc/port -Isrc/sdlpop \\",
                               "-include src/port/gnw_pop_glue.h -c",
                               '-O2 -std=gnu11 -DGNW -w -Isrc/port/sdl -Isrc/port -Isrc/sdlpop -c "$f"']},
        "manifest": {
            "kind": "folder",
            "name": "Prince of Persia",
            "folder": {"dir": "game", "needs": "PRINCE.DAT", "quiet": True,
                       "takes": "^([A-Z0-9_]+\\.DAT|PRINCE\\.EXE|SDLPOP\\.INI|MOD\\.INI)$"},
            "steps": [{"python": ["pop_pack.py", "PrinceOfPersia.pop", "game", "--renderer", "pop_render.wasm"],
                       "tools": ["pop_render.wasm"], "out": "PrinceOfPersia.pop"}],
            "options": [{"id": "music", "label": "wfMusic", "default": "pcm11", "choices": [
                {"id": "pcm11", "args": [], "text": "popMusic_pcm11"},
                {"id": "pcm22", "args": ["--music-rate", "22050"], "text": "popMusic_pcm22"},
                {"id": "adpcm11", "args": ["--music-codec", "adpcm"], "text": "popMusic_adpcm11"},
                {"id": "adpcm22", "args": ["--music-rate", "22050", "--music-codec", "adpcm"], "text": "popMusic_adpcm22"},
                {"id": "live", "args": ["--no-music"], "text": "popMusic_live"}]}],
            "output": "PrinceOfPersia.pop",
            "sd_path": "/homebrews/PrinceOfPersia.pop",
            "also": ["/homebrews/PrinceOfPersia.bin"],
            "ui": {"button": "generatePop", "reading": "readingWf", "working": "packingPop",
                   "romStep": "stepPop", "any": "popAny", "label": "popLabel"},
        },
    },
    # Tyrian: the freeware Tyrian 2.1 (tyrian21.zip, or its folder), packed by the port's
    # ty_pack.py into the Tyrian.ty next to its .bin. ty_render is the port's headless harness
    # (OpenTyrian's music player): as WebAssembly, with wasi-libc's emulated mmap for its pack,
    # and no setjmp (only the game loop, which the renderer does not run, jumps).
    "tyrian": {
        "port": "https://github.com/landsat77/tyrian-gnw",
        "script": "tools/ty_pack.py",
        "readme_has": ["ty_pack.py Tyrian.ty", "/homebrews/Tyrian.ty", "tyrian21"],
        "renderer": {"name": "ty_render.wasm", "build": "tools/build_renderers.sh",
                     "groups": [
                         {"flags": ["-O2", "-std=gnu11", "-DGNW", "-DNDEBUG", "-w", "-Isrc/port", "-Isrc/port/sdl",
                                    "-Isrc/ot", "-include", "src/port/gnw_ty_glue.h"],
                          "mk": {"file": "src/ot/sources.mk", "vars": ["OT_FILES", "OT_RENDER_FILES"], "prefix": "src/ot/"},
                          "sources": ["src/port/ty_file.c", "src/port/ty_video.c", "src/port/ty_sdl.c",
                                      "src/port/ty_core.c", "src/port/ty_loudness.c", "src/port/ty_state.c"]},
                         {"flags": ["-O2", "-std=gnu11", "-DGNW", "-DNDEBUG", "-w", "-Isrc/port", "-Isrc/port/sdl",
                                    "-Isrc/ot", "-D_WASI_EMULATED_MMAN"],
                          "sources": ["src/port/ty_alloc.c", "src/port/ty_pack.c", "src/port/ty_music.c",
                                      "src/port/ty_render.c", "harness/ty_host.c"]}],
                     "link": ["-lwasi-emulated-mman"],
                     "check": ['INC="-Isrc/port -Isrc/port/sdl -Isrc/ot"', 'DEFS="-DGNW -DNDEBUG"',
                               "for f in $OT_FILES $OT_RENDER_FILES; do",
                               "-O2 -std=gnu11 $DEFS -w $INC -include src/port/gnw_ty_glue.h",
                               "for f in ty_file.c ty_video.c ty_sdl.c ty_core.c ty_loudness.c ty_state.c; do",
                               "for f in src/port/ty_alloc.c src/port/ty_pack.c src/port/ty_music.c src/port/ty_render.c harness/ty_host.c; do",
                               '-O2 -std=gnu11 $DEFS -w $INC -c "$f"']},
        "manifest": {
            "kind": "folder",
            "name": "Tyrian 2.1",
            # (its file types are common ones: a folder that is not Tyrian's is just not Tyrian)
            "folder": {"dir": "game", "needs": "TYRIAN1.LVL", "quiet": True,
                       "takes": "^[^./]+\\.(SHP|DAT|LVL|SND|PIC|MUS|HDT|CDT|ANM|[0-9])$"},
            "steps": [{"python": ["ty_pack.py", "Tyrian.ty", "game", "--renderer", "ty_render.wasm"],
                       "tools": ["ty_render.wasm"], "out": "Tyrian.ty"}],
            "options": [{"id": "music", "label": "wfMusic", "default": "adpcm11", "choices": [
                {"id": "adpcm11", "args": [], "text": "tyMusic_adpcm11"},
                {"id": "adpcm22", "args": ["--music-rate", "22050"], "text": "tyMusic_adpcm22"},
                {"id": "pcm22", "args": ["--music-rate", "22050", "--music-codec", "pcm"], "text": "tyMusic_pcm22"},
                {"id": "none", "args": ["--no-music"], "text": "tyMusic_none"}]}],
            "output": "Tyrian.ty",
            "sd_path": "/homebrews/Tyrian.ty",
            "also": ["/homebrews/Tyrian.bin"],
            "ui": {"button": "generateTy", "reading": "readingWf", "working": "packingTy",
                   "romStep": "stepTy", "any": "tyAny", "label": "tyLabel"},
        },
    },
}


def mk_list(port, mk, var):
    """A variable of a sources.mk, as the port's build_renderers.sh reads it: from 'VAR =' to
    the next empty line, without the backslashes."""
    lines, on = [], False
    for line in open(os.path.join(port, mk)).read().split("\n"):
        if line.startswith(var + " ="):
            on, line = True, line[len(var) + 2:]
        elif on and not line.strip():
            break
        if on:
            lines.append(line.replace("\\", " "))
    return " ".join(lines).split()


def vendor_file(gid, port):
    g = FILE_GAMES[gid]
    src = os.path.join(port, g["script"])
    readme = open(os.path.join(port, "README.md")).read()
    if not os.path.exists(src) or any(x not in readme for x in g["readme_has"]):
        sys.exit(f"{gid}: the port's preparation step changed (README / {g['script']}): check it")
    folder = os.path.dirname(g["script"])
    dst = os.path.join(ROOT, "games", gid)
    wz = g.get("wasm")
    rz = g.get("renderer")
    old_rend = os.path.join(dst, folder, rz["name"]) if rz else None
    keep_rend = (open(old_rend, "rb").read() if rz and os.environ.get("VENDOR_NO_WASM") and os.path.exists(old_rend)
                 else None)
    old_wasm = os.path.join(dst, wz["name"]) if wz else None
    keep = open(old_wasm, "rb").read() if wz and os.environ.get("VENDOR_NO_WASM") and os.path.exists(old_wasm) else None
    old_lic = os.path.join(dst, "LICENSE-" + wz["repo"].rstrip("/").split("/")[-1] + ".txt") if wz else None
    keep_lic = open(old_lic, "rb").read() if keep is not None and os.path.exists(old_lic) else None
    shutil.rmtree(dst, ignore_errors=True)
    copy_script = g.get("copy_script", True)
    os.makedirs(os.path.join(dst, folder) if copy_script else dst)
    if copy_script:
        shutil.copy2(src, os.path.join(dst, g["script"]))
    shutil.copy2(os.path.join(port, g.get("license", "LICENSE")), os.path.join(dst, "LICENSE.txt"))
    commit = git(port, "rev-parse", "HEAD")
    m = g["manifest"]
    extra = []
    if rz:
        # the port's native program, built for WebAssembly with its flags (renderer_sources_sha256:
        # what it was built from, so the monthly check sees a change without rebuilding it)
        build = open(os.path.join(port, rz["build"])).read()
        if any(f not in build for f in rz["check"]) or any(
                x not in open(os.path.join(port, f)).read() for f, xs in rz.get("check_files", {}).items() for x in xs):
            sys.exit(f"{gid}: {rz['build']} builds {rz['name'][:-5]} another way now: check its flags")
        def sources(gr):                            # (a sources.mk's lists first, as the port's script)
            mk = gr.get("mk")
            listed = [mk["prefix"] + f for v in mk["vars"] for f in mk_list(port, mk["file"], v)] if mk else []
            return listed + gr["sources"]
        groups = [{"flags": gr["flags"], "sources": sources(gr)} for gr in rz["groups"]]
        spec = {"groups": groups, "link": rz.get("link", []), "cxx": rz.get("cxx", False)}
        if rz.get("eh"):
            spec["eh"] = True
        if keep_rend is not None:
            open(old_rend, "wb").write(keep_rend)
        else:
            subprocess.check_call([sys.executable, os.path.join(HERE, "c_tool", "build.py"), port, old_rend, json.dumps(spec)])
        import hashlib
        h = hashlib.sha256(json.dumps(spec, sort_keys=True).encode())
        for gr in groups:
            for f in gr["sources"]:
                h.update(open(os.path.join(port, f), "rb").read())
        m = {**m, "renderer_sources_sha256": h.hexdigest()}
        extra.append(f"{folder}/{rz['name']}")
    for f in g.get("copy", []):
        os.makedirs(os.path.dirname(os.path.join(dst, f)), exist_ok=True)
        shutil.copy2(os.path.join(port, f), os.path.join(dst, f))
        extra.append(f)
    lv = g.get("levels")
    if lv:
        # as the port's Makefile makes it (deterministic: the same bytes for the same sources)
        import re
        mk = open(os.path.join(port, lv["list"])).read()
        names = re.search(lv["var"] + r"\s*=\s*((?:[^\n]*\\\n)*[^\n]*)", mk).group(1).replace("\\", " ").split()
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.check_call([sys.executable, os.path.join(port, lv["tool"]), "--out-dir", tmp,
                                   "--blob", os.path.join(dst, lv["out"]), "--header", os.path.join(tmp, "h.h")]
                                  + [os.path.join(port, lv["dir"], n) for n in names], stdout=subprocess.DEVNULL)
        extra.append(lv["out"])
    if wz:
        if keep is not None:
            open(old_wasm, "wb").write(keep)
        elif not os.environ.get("VENDOR_NO_WASM"):
            subprocess.check_call([os.path.join(HERE, wz["build"]), port,
                                   os.environ.get(wz["env"]) or wz["commit"], old_wasm])
        # the upstream tool's own licence, next to the port's
        lic_src = os.environ.get(wz["env"])
        lic_dst = os.path.join(dst, "LICENSE-" + wz["repo"].rstrip("/").split("/")[-1] + ".txt")
        if keep_lic is not None:                    # (VENDOR_NO_WASM: the copy already here)
            open(lic_dst, "wb").write(keep_lic)
        elif lic_src:
            shutil.copy2(os.path.join(lic_src, "LICENSE"), lic_dst)
        else:
            import urllib.request
            raw = wz["repo"].replace("github.com", "raw.githubusercontent.com") + f"/{wz['commit']}/LICENSE"
            urllib.request.urlretrieve(raw, lic_dst)
        # the port's patch step, by its digest: a change there is a change of the packer
        import hashlib
        m = {**m, "packer_script_sha256": hashlib.sha256(open(src, "rb").read()).hexdigest()}
    manifest = {
        "id": gid,
        "kind": m["kind"],
        "name": m["name"],
        "port": g["port"],
        "port_commit": commit,
        "core_repo": wz["repo"] if wz else git(port, "remote", "get-url", "origin"),
        "core_commit": wz["commit"] if wz else commit,
        "sha1": {},
        "packages": [],
        "cwd": folder if copy_script else "",
        "dirs": ([folder] if copy_script else []) + sorted({os.path.dirname(f) for f in extra} - {folder, ""})
                + ([f"{folder}/{(m.get('folder') or m.get('zip'))['dir']}"] if ("folder" in m or "zip" in m) and copy_script else []),
        "files": ([g["script"]] if copy_script else []) + extra,
        **{k: v for k, v in m.items() if k not in ("kind", "name")},
    }
    with open(os.path.join(dst, "game.json"), "w") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    return manifest


# GameMaker Studio 1.x (gmrunner): the game as it comes (its .zip, Android .apk or Windows .exe,
# or its data.win with the files beside it), made into a .gmr pack and its .keys by the port's
# tools/gmr_prep.py, which runs pack.py (numpy, Pillow) and gmkeys.py. pack.py decodes and
# encodes Ogg with `soundfile` (libsndfile), which Pyodide lacks: the page's own soundfile.py
# (tools/sndfile/) stands in for it, over libsndfile built as WebAssembly (sndfile.wasm).
GM_GAMES = {
    "gmr": {
        "port": "https://github.com/julenvitoria/gmrunner-retro-go-sd",
        "scripts": ["tools/gmr_prep.py", "tools/pack.py", "tools/gmwin.py", "tools/gmkeys.py", "tools/disasm.py"],
        "readme_has": ["gmr_prep.py", "/roms/gmr/", "/cores/gmr.bin"],
        "license": "COPYING",
        "manifest": {
            "kind": "gmr",
            "name": "GameMaker Studio 1.x (gmrunner)",
            "packages": ["numpy", "pillow"],
            # the data file's names (gmr_prep.py's DATA_NAMES), the archives it opens, and the
            # bytecode versions it takes (GameMaker Studio 1.x)
            "gm": {"dir": "game", "data": ["data.win", "game.droid", "game.unx", "game.ios"],
                   "archives": [".zip", ".apk", ".exe"], "bytecode": [14, 16]},
            "steps": [{"python": ["gmr_prep.py", "{input}", "--out-dir", "out"], "tools": ["sndfile.wasm"],
                       "outs": "^out/[^/]+\\.(gmr|keys)$", "zipDir": "roms/gmr"}],
            "output": "{stem}.gmr.zip",
            "sd_path": "/roms/gmr/",
            "also": ["/cores/gmr.bin"],
            "ui": {"button": "generateGm", "reading": "readingGm", "working": "packingGm", "copyStep": "stepUnzipGm",
                   "romStep": "stepGm", "coreStep": "stepCoreGm", "any": "gmAny", "label": "gmLabel"},
        },
    },
}


def vendor_gm(gid, port):
    g = GM_GAMES[gid]
    readme = open(os.path.join(port, "README.md")).read() + open(os.path.join(port, "port", "README.md")).read()
    if any(not os.path.exists(os.path.join(port, s)) for s in g["scripts"]) or any(x not in readme for x in g["readme_has"]):
        sys.exit(f"{gid}: the port's preparation step changed (README / {', '.join(g['scripts'])}): check it")
    # every module of the port's tools/ these import (at any depth: gmkeys imports disasm)
    import re
    local = {os.path.splitext(n)[0] for n in os.listdir(os.path.join(port, "tools")) if n.endswith(".py")}
    have = {os.path.splitext(os.path.basename(s))[0] for s in g["scripts"]}
    for s in g["scripts"]:
        used = set(re.findall(r"^\s*(?:from|import)\s+(\w+)", open(os.path.join(port, s)).read(), re.M)) & local
        if used - have:
            sys.exit(f"{gid}: {s} imports {', '.join(sorted(used - have))}: add it to GM_GAMES' scripts")
    prep = open(os.path.join(port, "tools", "gmr_prep.py")).read()
    for name in g["manifest"]["gm"]["data"]:
        if f'"{name}"' not in prep:
            sys.exit(f"{gid}: gmr_prep.py no longer looks for {name}: check DATA_NAMES")
    dst = os.path.join(ROOT, "games", gid)
    wasm = os.path.join(dst, "tools", "sndfile.wasm")
    keep = open(wasm, "rb").read() if os.environ.get("VENDOR_NO_WASM") and os.path.exists(wasm) else None
    libs = ("libsndfile", "vorbis", "ogg")
    old_lic = {lib: open(os.path.join(dst, f"LICENSE-{lib}.txt"), "rb").read() for lib in libs
               if keep is not None and os.path.exists(os.path.join(dst, f"LICENSE-{lib}.txt"))}
    shutil.rmtree(dst, ignore_errors=True)
    os.makedirs(os.path.join(dst, "tools"))
    for s in g["scripts"]:
        shutil.copy2(os.path.join(port, s), os.path.join(dst, s))
    shutil.copy2(os.path.join(HERE, "sndfile", "soundfile.py"), os.path.join(dst, "tools", "soundfile.py"))
    if keep is not None:
        open(wasm, "wb").write(keep)
    else:
        subprocess.check_call([sys.executable, os.path.join(HERE, "sndfile", "build.py"), wasm])
    shutil.copy2(os.path.join(port, g["license"]), os.path.join(dst, "LICENSE.txt"))
    # the libraries in sndfile.wasm, with their licences: from the sources it was built from
    # (build/sndfile/src), or as they were (VENDOR_NO_WASM: the build kept)
    src = os.path.join(ROOT, "build", "sndfile", "src")
    for lib in libs:
        p = os.path.join(src, lib, "COPYING")
        if lib in old_lic:
            open(os.path.join(dst, f"LICENSE-{lib}.txt"), "wb").write(old_lic[lib])
        elif os.path.exists(p):
            shutil.copy2(p, os.path.join(dst, f"LICENSE-{lib}.txt"))
        else:
            sys.exit(f"{gid}: {p} missing (tools/sndfile/build.py fetches it)")
    import hashlib
    h = hashlib.sha256()
    for f in ("build.py", "main.c", "stub.c"):
        h.update(open(os.path.join(HERE, "sndfile", f), "rb").read())
    commit = git(port, "rev-parse", "HEAD")
    m = g["manifest"]
    manifest = {
        "id": gid,
        "kind": m["kind"],
        "name": m["name"],
        "port": g["port"],
        "port_commit": commit,
        "core_repo": g["port"],
        "core_commit": commit,
        "sha1": {},
        "cwd": "tools",
        "dirs": ["tools", f"tools/{m['gm']['dir']}", "tools/out"],
        "files": g["scripts"] + ["tools/soundfile.py"],
        "sndfile_sources_sha256": h.hexdigest(),
        **{k: v for k, v in m.items() if k not in ("kind", "name")},
    }
    with open(os.path.join(dst, "game.json"), "w") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    return manifest


# Mega-CD: a disc, its .cue with the files it names, made into the .chd its core takes. The
# page's own js/disc.js and js/chd.js make it: the port runs nothing here, so what is looked at
# is whether it still asks for that file, in its README and in the code that opens it.
DISC_GAMES = {
    "megacd": {
        "port": "https://github.com/julenvitoria/megacd-retro-go-sd",
        "asks": {"README.md": ["chdman createcd -hs 4896 -c cdzl,cdfl", "/roms/megacd/", "/bios/megacd/", "/data/megacd/", "Game.chd.sram"],
                 "src/cd/chd/chd_file.c": ["hunk > 2 * 2448"]},
        "manifest": {
            "kind": "disc",
            "name": "Mega-CD / Sega CD",
            "disc": True,
            "output": "{stem}.chd",
            "sd_path": "/roms/megacd/{stem}.chd",
            "also": ["/cores/megacd.bin"],
            "ui": {"button": "generateMcd", "reading": "readingMcd", "working": "packingMcd", "coreStep": "stepCoreMcd",
                   "romStep": "stepMcd", "any": "mcdAny", "via": "mcdVia", "label": "mcdLabel"},
        },
    },
    # DosAT, the PC core: an MS-DOS game goes as it is, in a folder, with a text file (.dos). The
    # page's js/dos.js writes it; the games measured with the core are in tools/dosat/known.json.
    "dosat": {
        "port": "https://github.com/julenvitoria/DosAT-retro-go-sd",
        "asks": {"docs/discos.en.md": ["`/roms/dos/`", "`/dos/MONKEY/`", "(8.3) names", "[autoexec]"],
                 "x86_cfg.c": ['"%s"' % k for k in ("cycles", "xms", "ems", "xms_kb", "hold_clock", "oplmode", "sbtype", "vga_pages",
                                                    "vga_stride", "vga_hz", "vsync_lock", "retrace_skip", "image", "cycles_for", "jit", "jit_kb", "mscdex")]},
        "known": "tools/dosat/known.json",
        "manifest": {
            "kind": "dos",
            "name": "MS-DOS (DosAT)",
            "dos": True,
            "output": "{stem}.zip",
            "sd_path": "/roms/dos/{stem}.dos",
            "also": ["/cores/dosat.bin"],
            # (the ports here that are of an MS-DOS game: theirs goes first)
            "own": ["anotherworld", "doom", "flashback", "jazz", "prince", "tyrian", "wolf3d"],
            "ui": {"button": "generateDos", "reading": "readingDos", "working": "packingDos", "copyStep": "stepCopyDos", "coreStep": "stepCoreDos",
                   "romStep": "stepDos", "any": "dosAny", "via": "dosVia", "label": "dosLabel"},
        },
    },
}


def vendor_disc(gid, port):
    g = DISC_GAMES[gid]
    for name, has in g["asks"].items():
        path = os.path.join(port, name)
        text = open(path).read() if os.path.exists(path) else ""
        for x in has:
            if x not in text:
                sys.exit(f"{gid}: no \"{x}\" in the port's {name} any more: check that js/{'dos' if gid == 'dosat' else 'chd'}.js makes the file it takes")
    dst = os.path.join(ROOT, "games", gid)
    shutil.rmtree(dst, ignore_errors=True)
    os.makedirs(dst)
    commit = git(port, "rev-parse", "HEAD")
    m = g["manifest"]
    manifest = {"id": gid, "kind": m["kind"], "name": m["name"], "port": g["port"], "port_commit": commit,
                "core_repo": g["port"], "core_commit": commit, "sha1": {}, "files": [],
                **{k: v for k, v in m.items() if k not in ("kind", "name")}}
    if "known" in g:
        manifest["known"] = json.load(open(os.path.join(ROOT, g["known"])))
    with open(os.path.join(dst, "game.json"), "w") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    return manifest


# TIC-80 (tic80-retro-go-sd): carts (.tic, .png, or .lua / .fnl / .moon projects) made into the
# .tic the core reads, and their covers, by the port's tools/tic_prep.py (Pillow for PNG carts
# and covers). It runs Lua through lupa -- the cart's code compiled to bytecode, Fennel's and
# MoonScript's compilers (the port's third_party/) -- which Pyodide lacks: the page's own
# lupa.py (tools/lua/) stands in for it, over Lua 5.3.6 built as WebAssembly (lua.wasm).
TIC_GAMES = {
    "tic80": {
        "port": "https://github.com/julenvitoria/tic80-retro-go-sd",
        "scripts": ["tools/tic_prep.py"],
        "data": ["third_party/fennel/fennel.lua", "third_party/moonscript/moonscript.lua",
                 "third_party/lulpeg/lulpeg.lua"],
        "licences": {"LICENSE.txt": "COPYING", "LICENSE-moonscript.txt": "third_party/moonscript/LICENSE",
                     "LICENSE-lulpeg.txt": "third_party/lulpeg/LICENSE"},
        "readme_has": ["tic_prep.py", "/roms/tic80/", "/cores/tic80.bin"],
        "manifest": {
            "kind": "tic",
            "name": "TIC-80 (tic80-retro-go-sd)",
            "packages": ["pillow"],
            # the carts go in tools/carts; the text projects' extensions the page takes (the
            # languages the core runs: Lua, and Fennel and MoonScript turned into it)
            "tic": {"dir": "carts", "text": ["lua", "fnl", "moon"]},
            "steps": [{"python": ["tic_prep.py", "{inputs}", "--out-dir", "out/roms/tic80"], "tools": ["lua.wasm"],
                       "outs": "^out/(roms|covers)/", "zipFrom": "out/", "partial": True}],
            "output": "{stem}-tic80.zip",
            "sd_path": "/roms/tic80/",
            "also": ["/cores/tic80.bin"],
            "ui": {"button": "generateTic", "reading": "readingTic", "working": "packingTic", "copyStep": "stepUnzipTic",
                   "romStep": "stepTic", "coreStep": "stepCoreTic", "any": "ticAny", "label": "ticLabel",
                   "labelMany": "ticLabelMany"},
        },
    },
}


def vendor_tic(gid, port):
    import hashlib
    import re
    g = TIC_GAMES[gid]
    readme = open(os.path.join(port, "README.md")).read()
    if any(not os.path.exists(os.path.join(port, f)) for f in g["scripts"] + g["data"]) or any(x not in readme for x in g["readme_has"]):
        sys.exit(f"{gid}: the port's preparation step changed (README / {', '.join(g['scripts'] + g['data'])}): check it")
    prep = open(os.path.join(port, "tools", "tic_prep.py")).read()
    local = {os.path.splitext(n)[0] for n in os.listdir(os.path.join(port, "tools")) if n.endswith(".py")}
    used = set(re.findall(r"^\s*(?:from|import)\s+(\w+)", prep, re.M)) & local
    if used:
        sys.exit(f"{gid}: tic_prep.py now imports {', '.join(sorted(used))}: add it to TIC_GAMES' scripts")
    for f in g["data"]:
        if os.path.basename(f) not in prep:
            sys.exit(f"{gid}: tic_prep.py no longer reads {f}: check TIC_GAMES' data")
    dst = os.path.join(ROOT, "games", gid)
    wasm = os.path.join(dst, "tools", "lua.wasm")
    keep = open(wasm, "rb").read() if os.environ.get("VENDOR_NO_WASM") and os.path.exists(wasm) else None
    lua_lic = os.path.join(dst, "LICENSE-lua.txt")
    keep_lic = open(lua_lic, "rb").read() if keep is not None and os.path.exists(lua_lic) else None
    shutil.rmtree(dst, ignore_errors=True)
    for f in g["scripts"] + g["data"]:
        os.makedirs(os.path.join(dst, os.path.dirname(f)), exist_ok=True)
        shutil.copy2(os.path.join(port, f), os.path.join(dst, f))
    shutil.copy2(os.path.join(HERE, "lua", "lupa.py"), os.path.join(dst, "tools", "lupa.py"))
    if keep is not None:
        open(wasm, "wb").write(keep)
    else:
        subprocess.check_call([sys.executable, os.path.join(HERE, "lua", "build.py"), wasm])
    for to, frm in g["licences"].items():
        shutil.copy2(os.path.join(port, frm), os.path.join(dst, to))
    # Lua's licence: the notice at the end of lua.h (the sources lua.wasm was built from)
    if keep_lic is not None:
        open(lua_lic, "wb").write(keep_lic)
    else:
        h = open(os.path.join(ROOT, "build", "lua", "src", "lua.h")).read()
        open(lua_lic, "w").write(h[h.rindex("/****"):])
    hh = hashlib.sha256()
    for f in ("build.py", "main.c", "stub.c"):
        hh.update(open(os.path.join(HERE, "lua", f), "rb").read())
    commit = git(port, "rev-parse", "HEAD")
    m = g["manifest"]
    manifest = {
        "id": gid, "kind": m["kind"], "name": m["name"], "port": g["port"],
        "port_commit": commit, "core_repo": g["port"], "core_commit": commit, "sha1": {},
        "cwd": "tools",
        "dirs": ["tools", f"tools/{m['tic']['dir']}", "tools/out/roms/tic80"] + sorted({os.path.dirname(f) for f in g["data"]}),
        "files": g["scripts"] + ["tools/lupa.py"] + g["data"],
        "lua_sources_sha256": hh.hexdigest(),
        **{k: v for k, v in m.items() if k not in ("kind", "name")},
    }
    with open(os.path.join(dst, "game.json"), "w") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    return manifest


# OpenBOR (openbor-retro-go-sd): a game's .pak made into the .pak, the image and the cover the core
# reads, by the port's tools/prepare.py and the tools it runs: scripts, which runner.py runs in the
# same Python, and two C programs built as WebAssembly (tools/openbor/build.py).
# known.json: the games tried on the console, by the SHA-1 of their .pak's table of names, with
# what each was prepared with (the port's README has the same table).
PAK_GAMES = {
    "openbor": {
        "port": "https://github.com/julenvitoria/openbor-retro-go-sd",
        "scripts": ["prepare.py", "paknorm.py", "pakslim.py", "pakshare.py", "pakchunks.py", "pakcover.py"],
        "wasm": ["openbor_mkimage.wasm", "openbor_pakmusic.wasm"],
        "licences": {"LICENSE.txt": "COPYING", "LICENSE-OpenBOR.txt": "third_party/openbor/LICENSE"},
        "readme_has": ["prepare.py", "--slim", "--lazy", "--tables", "--share"],
        "manifest": {
            "kind": "pak",
            "name": "OpenBOR (openbor-retro-go-sd)",
            "packages": ["pillow"],
            "pak": {"dir": "in"},
            "options": [{"id": "mode", "label": "borMode", "default": "lazy", "choices": [
                {"id": "full", "args": []},
                {"id": "slim", "args": ["--slim"]},
                {"id": "lazy", "args": ["--slim", "--lazy"]},
                {"id": "tables", "args": ["--slim", "--lazy", "--tables"]},
                {"id": "share", "args": ["--lazy", "--tables", "--share"]}]}],
            "steps": [{"python": ["prepare.py", "{input}", "--name", "{stem}", "--out", "out"],
                       "tools": ["openbor_mkimage.wasm", "openbor_pakmusic.wasm"],
                       "outs": "^out/(roms|covers)/", "zipFrom": "out/", "blob": True}],
            "output": "{stem}-openbor.zip",
            "sd_path": "/roms/openbor/",
            "also": ["/cores/openbor.bin", "/cores/openbor.ro"],
            "ui": {"button": "generateBor", "working": "packingBor", "copyStep": "stepUnzipBor", "romStep": "stepBor",
                   "coreStep": "stepCoreBor", "any": "borAny", "label": "borLabel"},
        },
    },
}


def vendor_pak(gid, port):
    import re
    g = PAK_GAMES[gid]
    readme = open(os.path.join(port, "README.md")).read()
    tools = os.path.join(port, "tools")
    if any(not os.path.exists(os.path.join(tools, f)) for f in g["scripts"]) or any(x not in readme for x in g["readme_has"]):
        sys.exit(f"{gid}: the port's preparation step changed (README / {', '.join(g['scripts'])}): check it")
    # what prepare.py runs or imports must be here
    prep = open(os.path.join(tools, "prepare.py")).read()
    for t in re.findall(r"tool\('([\w.]+)'\)", prep):
        if t not in g["scripts"] and t + ".wasm" not in g["wasm"]:
            sys.exit(f"{gid}: prepare.py now runs {t}: add it to PAK_GAMES")
    dst = os.path.join(ROOT, "games", gid)
    # (what is not made again with VENDOR_NO_WASM: the programs and their libraries' licences)
    built = [os.path.join("tools", w) for w in g["wasm"]] + ["LICENSE-libraries.txt"]
    keep = {f: open(os.path.join(dst, f), "rb").read() for f in built if os.path.exists(os.path.join(dst, f))} \
        if os.environ.get("VENDOR_NO_WASM") else {}
    shutil.rmtree(dst, ignore_errors=True)
    os.makedirs(os.path.join(dst, "tools"))
    for f in g["scripts"]:
        shutil.copy(os.path.join(tools, f), os.path.join(dst, "tools", f))
    for to, frm in g["licences"].items():
        shutil.copy(os.path.join(port, frm), os.path.join(dst, to))
    if keep:
        for f, data in keep.items():
            open(os.path.join(dst, f), "wb").write(data)
    else:
        subprocess.check_call([sys.executable, os.path.join(HERE, "openbor", "build.py"), port, os.path.join(dst, "tools"),
                               os.path.join(dst, "LICENSE-libraries.txt")])
    sources = subprocess.check_output([sys.executable, os.path.join(HERE, "openbor", "build.py"), "--sources", port], text=True).strip()
    commit = git(port, "rev-parse", "HEAD")
    m = g["manifest"]
    manifest = {
        "id": gid, "kind": m["kind"], "name": m["name"], "port": g["port"],
        "port_commit": commit, "core_repo": g["port"], "core_commit": commit, "sha1": {},
        "cwd": "tools", "dirs": ["tools", f"tools/{m['pak']['dir']}", "tools/out"],
        "files": ["tools/" + f for f in g["scripts"]],
        "sources_sha256": sources,
        **{k: v for k, v in m.items() if k not in ("kind", "name")},
        "known": json.load(open(os.path.join(HERE, "openbor", "known.json"))),
    }
    with open(os.path.join(dst, "game.json"), "w") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    return manifest


def add_to_index(gid):
    index = os.path.join(ROOT, "games", "index.json")
    ids = json.load(open(index)) if os.path.exists(index) else []
    if gid not in ids:
        ids.append(gid)
    with open(index, "w") as f:
        json.dump(sorted(ids), f, indent=2)
        f.write("\n")


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in {**GAMES, **WAD_GAMES, **FILE_GAMES, **GM_GAMES, **DISC_GAMES, **TIC_GAMES, **PAK_GAMES}:
        sys.exit(__doc__)
    gid, port = sys.argv[1], os.path.abspath(sys.argv[2])
    if gid in DISC_GAMES:
        m = vendor_disc(gid, port)
        add_to_index(gid)
        print(f"{gid}: {m['port']} @ {m['port_commit'][:10]} still takes what the page makes (js/{'dos' if gid == 'dosat' else 'chd'}.js)")
        return
    if gid in PAK_GAMES:
        m = vendor_pak(gid, port)
        add_to_index(gid)
        print(f"{gid}: {', '.join(os.path.basename(f) for f in m['files'])} + openbor_mkimage.wasm, openbor_pakmusic.wasm from {m['port']} @ {m['port_commit'][:10]}")
        return
    if gid in TIC_GAMES:
        m = vendor_tic(gid, port)
        add_to_index(gid)
        print(f"{gid}: {', '.join(os.path.basename(f) for f in m['files'])} + lua.wasm from {m['port']} @ {m['port_commit'][:10]}")
        return
    if gid in GM_GAMES:
        m = vendor_gm(gid, port)
        add_to_index(gid)
        print(f"{gid}: {', '.join(os.path.basename(f) for f in m['files'])} + sndfile.wasm from {m['port']} @ {m['port_commit'][:10]}")
        return
    if gid in FILE_GAMES:
        m = vendor_file(gid, port)
        add_to_index(gid)
        print(f"{gid}: {(m["files"] or [m.get("steps", [{}])[0].get("wasm", "")])[0]} from {m["port"]} @ {m["port_commit"][:10]}")
        return
    if gid in WAD_GAMES:
        m = vendor_wad(gid, port)
        add_to_index(gid)
        print(f"{gid}: wadwide.py + whd_gen.wasm from {m['core_repo']} @ {m['core_commit'][:10]}")
        return
    g = GAMES[gid]
    core = os.path.join(port, g["core"])
    src = os.path.join(core, g["dir"])
    if not os.path.isdir(src):
        sys.exit(f"{src}: not found (git submodule update --init {g['core']} ?)")

    dst = os.path.join(ROOT, "games", gid)
    shutil.rmtree(dst, ignore_errors=True)
    files, folders = [], []
    for base, dirs, names in os.walk(src):
        dirs[:] = sorted(d for d in dirs if d != "__pycache__" and not d.startswith("."))
        # (folders the tool writes into, e.g. zelda3's sprites/, which only holds a .gitignore)
        folders += [os.path.join(g["dir"], os.path.relpath(os.path.join(base, d), src)).replace(os.sep, "/") for d in dirs]
        for n in sorted(names):
            if n.startswith(".") or any(n.endswith(s) for s in g["skip"]):
                continue
            rel = os.path.relpath(os.path.join(base, n), src)
            os.makedirs(os.path.join(dst, g["dir"], os.path.dirname(rel)), exist_ok=True)
            shutil.copy2(os.path.join(base, n), os.path.join(dst, g["dir"], rel))
            files.append(os.path.join(g["dir"], rel).replace(os.sep, "/"))
    for rel in g["extra"]:
        os.makedirs(os.path.join(dst, os.path.dirname(rel)), exist_ok=True)
        shutil.copy2(os.path.join(core, rel), os.path.join(dst, rel))
        files.append(rel)
        if os.path.dirname(rel) not in folders:
            folders.append(os.path.dirname(rel))
    util = open(os.path.join(src, "util.py")).read().upper()
    for h in g["sha1"]:
        if h not in util:
            sys.exit(f"{gid}: SHA-1 {h} is no longer in the port's util.py: update GAMES")
    langs = None
    if g.get("languages"):
        # 'SHA1' : ('code', 'label'), lines of util.py's table
        import re
        body = open(os.path.join(src, "util.py")).read()
        table = body[body.index(g["languages"]["table"] + " = {"):]
        table = table[:table.index("}")]
        found = re.findall(r"'([0-9A-Fa-f]{40})'\s*:\s*\('([^']+)',\s*'([^']*)'\)", table)
        langs = dict(g["languages"])
        del langs["table"]
        langs["sha1"] = {h.upper(): [code, label] for h, code, label in found if code != "us"}
        if not langs["sha1"]:
            sys.exit(f"{gid}: no languages found in util.py's {g['languages']['table']}")
    lic = [n for n in os.listdir(core) if n.upper().startswith("LICENSE")]
    for n in lic:
        shutil.copy2(os.path.join(core, n), os.path.join(dst, "LICENSE.txt"))

    manifest = {
        "id": gid,
        "name": g["name"],
        "port": g["port"],
        "port_commit": git(port, "rev-parse", "HEAD"),
        "core_repo": git(core, "remote", "get-url", "origin"),
        "core_commit": git(core, "rev-parse", "HEAD"),
        "cwd": g["dir"],
        "argv": g["argv"],
        "rom": g["rom"],
        "packages": g["packages"],
        "output": g["output"],
        "sd_path": g["sd_path"],
        "also": g["also"],
        "sha1": g["sha1"],
        **({"languages": langs} if langs else {}),
        "dirs": [g["dir"]] + folders,
        "files": files,
    }
    with open(os.path.join(dst, "game.json"), "w") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")

    add_to_index(gid)
    print(f"{gid}: {len(files)} files from {manifest['core_repo']} @ {manifest['core_commit'][:10]}")


if __name__ == "__main__":
    main()
