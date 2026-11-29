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
            "extra_files": {"TITLE.SCR / TRACKS.AD4": "https://github.com/XProger/OpenLara/tree/master/src/platform/gba/data"},
            "ui": {"button": "generateTr", "reading": "readingTr", "working": "packingTr", "copyStep": "stepUnzip",
                   "romStep": "stepTr", "coreStep": "stepCoreTr", "any": "trAny", "other": "trOther", "label": "trLabel",
                   "needs": "trNeeds"},
        },
    },
}


def vendor_file(gid, port):
    g = FILE_GAMES[gid]
    src = os.path.join(port, g["script"])
    readme = open(os.path.join(port, "README.md")).read()
    if not os.path.exists(src) or any(x not in readme for x in g["readme_has"]):
        sys.exit(f"{gid}: the port's preparation step changed (README / {g['script']}): check it")
    folder = os.path.dirname(g["script"])
    dst = os.path.join(ROOT, "games", gid)
    wz = g.get("wasm")
    old_wasm = os.path.join(dst, wz["name"]) if wz else None
    keep = open(old_wasm, "rb").read() if wz and os.environ.get("VENDOR_NO_WASM") and os.path.exists(old_wasm) else None
    old_lic = os.path.join(dst, "LICENSE-" + wz["repo"].rstrip("/").split("/")[-1] + ".txt") if wz else None
    keep_lic = open(old_lic, "rb").read() if keep is not None and os.path.exists(old_lic) else None
    shutil.rmtree(dst, ignore_errors=True)
    copy_script = g.get("copy_script", True)
    os.makedirs(os.path.join(dst, folder) if copy_script else dst)
    if copy_script:
        shutil.copy2(src, os.path.join(dst, g["script"]))
    shutil.copy2(os.path.join(port, "LICENSE"), os.path.join(dst, "LICENSE.txt"))
    commit = git(port, "rev-parse", "HEAD")
    m = g["manifest"]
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
        "dirs": ([folder] if copy_script else []) + ([f"{folder}/{m['folder']['dir']}"] if "folder" in m and copy_script else []),
        "files": [g["script"]] if copy_script else [],
        **{k: v for k, v in m.items() if k not in ("kind", "name")},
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
    if len(sys.argv) != 3 or sys.argv[1] not in {**GAMES, **WAD_GAMES, **FILE_GAMES}:
        sys.exit(__doc__)
    gid, port = sys.argv[1], os.path.abspath(sys.argv[2])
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
