#!/usr/bin/env python3
"""Copy a port's asset extractor into games/<id>/ and write its manifest (game.json).

The page runs these files unchanged, in the browser (Pyodide), so the .dat it makes is the
one `make` makes in the port's own tree. Each game is pinned to the commits it was copied
from: when the port changes its extractor, run this again from a checkout of the new
version and commit the result.

  tools/vendor.py smw    /path/to/smw-retro-go-sd
  tools/vendor.py zelda3 /path/to/zelda3-retro-go-sd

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


def git(path, *args):
    return subprocess.check_output(["git", "-C", path, *args], text=True).strip()


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in GAMES:
        sys.exit(__doc__)
    gid, port = sys.argv[1], os.path.abspath(sys.argv[2])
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

    index = os.path.join(ROOT, "games", "index.json")
    ids = json.load(open(index)) if os.path.exists(index) else []
    if gid not in ids:
        ids.append(gid)
    with open(index, "w") as f:
        json.dump(sorted(ids), f, indent=2)
        f.write("\n")
    print(f"{gid}: {len(files)} files from {manifest['core_repo']} @ {manifest['core_commit'][:10]}")


if __name__ == "__main__":
    main()
