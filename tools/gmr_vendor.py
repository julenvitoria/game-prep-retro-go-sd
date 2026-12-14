#!/usr/bin/env python3
"""Copy gmrunner's game converter (gmr_prep.py and the modules it uses) from one of its releases.

  tools/gmr_vendor.py vX.Y.Z [--sha256 HEX]

The gmrunner core (GameMaker Studio 1.x games on the Game & Watch,
https://github.com/julenvitoria/gmrunner-retro-go-sd) ships its tools in every release as
gmrunner-tools-vX.Y.Z.zip. This downloads that zip into an empty folder of its own under
build/, checks it (against --sha256 when given), takes the files of its one folder into
games/gmr/tools/ (nothing else, nothing run), the repository's COPYING (GPL-2.0) as
games/gmr/LICENSE.txt, and records the release, the zip's SHA-256 and
each file's in games/gmr/game.json. tools/gmr.py checks those before every run.

Then test with tools/gmr.py and commit games/gmr/.
"""
import argparse
import hashlib
import io
import json
import os
import shutil
import sys
import tempfile
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REPO = "julenvitoria/gmrunner-retro-go-sd"
GAME = os.path.join(ROOT, "games", "gmr")
FILES = ("gmr_prep.py", "pack.py", "gmkeys.py", "gmwin.py", "disasm.py", "requirements.txt")


def sha256(b):
    return hashlib.sha256(b).hexdigest()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("tag", help="the gmrunner release, e.g. v0.2.0")
    ap.add_argument("--sha256", help="the zip's expected SHA-256")
    a = ap.parse_args()

    name = f"gmrunner-tools-{a.tag}.zip"
    url = f"https://github.com/{REPO}/releases/download/{a.tag}/{name}"
    os.makedirs(os.path.join(ROOT, "build"), exist_ok=True)
    dl = tempfile.mkdtemp(prefix="gmr-dl-", dir=os.path.join(ROOT, "build"))
    try:
        print(f"downloading {url}")
        with urllib.request.urlopen(url) as r:
            blob = r.read()
        with open(os.path.join(dl, name), "wb") as f:
            f.write(blob)
        h = sha256(blob)
        if a.sha256 and h != a.sha256.lower():
            sys.exit(f"{name}: SHA-256 {h}, expected {a.sha256}")
        z = zipfile.ZipFile(io.BytesIO(blob))
        top = f"gmrunner-tools-{a.tag}/"
        got = {}
        for f in FILES:
            try:
                got[f] = z.read(top + f)
            except KeyError:
                sys.exit(f"{name}: no {top}{f} in it")
        lic_url = f"https://raw.githubusercontent.com/{REPO}/{a.tag}/COPYING"
        with urllib.request.urlopen(lic_url) as r:
            lic = r.read()
        tools = os.path.join(GAME, "tools")
        shutil.rmtree(tools, ignore_errors=True)
        os.makedirs(tools)
        for f, b in got.items():
            with open(os.path.join(tools, f), "wb") as o:
                o.write(b)
        with open(os.path.join(GAME, "LICENSE.txt"), "wb") as o:
            o.write(lic)                         # gmrunner is GPL-2.0
        mpath = os.path.join(GAME, "game.json")
        m = json.load(open(mpath)) if os.path.exists(mpath) else {}
        m.update({
            "id": "gmr",
            "name": "GameMaker Studio 1.x (gmrunner)",
            "port": f"https://github.com/{REPO}",
            "release": a.tag,
            "tools_zip": name,
            "tools_zip_sha256": h,
            "tools_sha256": {f: sha256(b) for f, b in got.items()},
        })
        with open(mpath, "w") as o:
            json.dump(m, o, indent=2)
            o.write("\n")
        print(f"games/gmr/tools/: {', '.join(FILES)} from {a.tag} (zip SHA-256 {h})")
    finally:
        shutil.rmtree(dl, ignore_errors=True)


if __name__ == "__main__":
    main()
