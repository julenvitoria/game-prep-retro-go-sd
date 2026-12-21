#!/usr/bin/env python3
"""Run a game's extractor with this machine's Python, the way the page does in the browser.

  tools/run_local.py ROM [LANGUAGE_ROM...] [-o OUT.dat] [--keep-temp]

The game is told by the ROM's SHA-1 (after an optional 512-byte copier header), as on the
page; for a game with languages (Zelda 3), translated ROMs after the base one add theirs. Its files are copied into a temporary folder (deleted afterwards), runner.run() runs
the tool there, and the .dat is written to OUT (default: the tool's own file name, here).
Needs Pillow and PyYAML for Zelda 3 (pip install -r requirements.txt).

Compare with the port's own `make` to check the page:  cmp OUT.dat <port>/.../xxx_assets.dat
"""
import argparse
import atexit
import hashlib
import json
import os
import shutil
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
import runner  # noqa: E402


def strip_header(rom):
    return rom[0x200:] if (len(rom) & 0xFFFFF) == 0x200 else rom


def manifests():
    for gid in json.load(open(os.path.join(ROOT, "games", "index.json"))):
        yield json.load(open(os.path.join(ROOT, "games", gid, "game.json")))


def sha1_of(rom):
    return hashlib.sha1(strip_header(rom)).hexdigest().upper()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("roms", nargs="+", metavar="ROM")
    ap.add_argument("-o", "--out")
    ap.add_argument("--keep-temp", action="store_true")
    args = ap.parse_args()

    roms = [open(r, "rb").read() for r in args.roms]
    sha1 = sha1_of(roms[0])
    m = next((g for g in manifests() if sha1 in g["sha1"]), None)
    if not m:
        sys.exit(f"{args.roms[0]}: SHA-1 {sha1}: not a base ROM any game here takes")
    print(f"{m['name']} ({m['sha1'][sha1]})")
    langs = {}                                   # code -> ROM, in the order given
    for path, rom in zip(args.roms[1:], roms[1:]):
        h = sha1_of(rom)
        hit = m.get("languages", {}).get("sha1", {}).get(h)
        if not hit:
            sys.exit(f"{path}: SHA-1 {h}: not a language ROM {m['name']} takes")
        print(f"  + {hit[0]}: {hit[1]}")
        langs.setdefault(hit[0], rom)

    os.makedirs(os.path.join(ROOT, "build"), exist_ok=True)      # (never the system's /tmp)
    tmp = tempfile.mkdtemp(prefix="gwx-", dir=os.path.join(ROOT, "build"))
    if not args.keep_temp:
        atexit.register(shutil.rmtree, tmp, True)
    for d in m["dirs"]:
        os.makedirs(os.path.join(tmp, d), exist_ok=True)
    for f in m["files"]:
        shutil.copy2(os.path.join(ROOT, "games", m["id"], f), os.path.join(tmp, f))
    with open(os.path.join(tmp, m["cwd"], m["rom"]), "wb") as f:
        f.write(roms[0])        # (as given: the tool strips a header itself, as with make)
    for code, rom in langs.items():
        with open(os.path.join(tmp, m["cwd"], m["languages"]["rom"].replace("{code}", code)), "wb") as f:
            f.write(rom)

    out = runner.run_all(tmp, m, list(langs))
    dst = args.out or m["output"]
    shutil.copyfile(out, dst)
    print(f"{dst}: {os.path.getsize(dst)} bytes -> SD {m['sd_path']}")
    if args.keep_temp:
        print(f"(work folder kept: {tmp})")


if __name__ == "__main__":
    main()
