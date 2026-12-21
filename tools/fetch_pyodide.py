#!/usr/bin/env python3
"""Put the Pyodide files the page needs in pyodide/, so it does not depend on a CDN.

  tools/fetch_pyodide.py [VERSION]        (default: the one worker.js names)

Takes them from Pyodide's own GitHub release: the core (pyodide.js, the .wasm, the standard
library) and, from the full release, only the wheels some game needs (Pillow and PyYAML for
Zelda 3; see the games' "packages"), each checked against pyodide-lock.json's SHA-256. The
full release is about 300 MB: it is streamed and only those wheels are kept.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEST = os.path.join(ROOT, "pyodide")
CORE = ["pyodide.js", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"]
URL = "https://github.com/pyodide/pyodide/releases/download/{v}/{f}"


def packages():
    names = set()
    for gid in json.load(open(os.path.join(ROOT, "games", "index.json"))):
        names |= set(json.load(open(os.path.join(ROOT, "games", gid, "game.json"))).get("packages", []))   # (a disc game has none)
    return sorted(names)


def main():
    worker = open(os.path.join(ROOT, "worker.js")).read()
    v = sys.argv[1] if len(sys.argv) > 1 else re.search(r'PYODIDE_VERSION = "([^"]+)"', worker).group(1)
    # (the download, 300 MB, in build/: never the system's /tmp)
    os.makedirs(os.path.join(ROOT, "build"), exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="pyodide-", dir=os.path.join(ROOT, "build"))
    try:
        core = os.path.join(tmp, "core.tar.bz2")
        subprocess.check_call(["curl", "-fsSL", "-o", core, URL.format(v=v, f=f"pyodide-core-{v}.tar.bz2")])
        subprocess.check_call(["tar", "xjf", core, "-C", tmp])
        lock = json.load(open(os.path.join(tmp, "pyodide", "pyodide-lock.json")))

        # the wheels, with what they depend on
        want, todo = {}, packages()
        while todo:
            n = todo.pop()
            if n in want:
                continue
            want[n] = lock["packages"][n]
            todo += want[n]["depends"]
        files = [p["file_name"] for p in want.values()]
        if files:
            print("wheels:", ", ".join(files))
            full = subprocess.Popen(["curl", "-fsSL", URL.format(v=v, f=f"pyodide-{v}.tar.bz2")], stdout=subprocess.PIPE)
            subprocess.check_call(["tar", "xjf", "-", "-C", tmp] + [f"pyodide/{f}" for f in files], stdin=full.stdout)
            if full.wait():
                sys.exit("download of the full release failed")
        for p in want.values():
            got = hashlib.sha256(open(os.path.join(tmp, "pyodide", p["file_name"]), "rb").read()).hexdigest()
            if got != p["sha256"]:
                sys.exit(f"{p['file_name']}: SHA-256 does not match pyodide-lock.json")

        shutil.rmtree(DEST, ignore_errors=True)
        os.makedirs(DEST)
        for f in CORE + files:
            shutil.copy2(os.path.join(tmp, "pyodide", f), os.path.join(DEST, f))
        with open(os.path.join(DEST, "VERSION"), "w") as f:
            f.write(v + "\n")
        total = sum(os.path.getsize(os.path.join(DEST, f)) for f in os.listdir(DEST))
        print(f"pyodide/ = Pyodide {v}, {len(os.listdir(DEST))} files, {total / 1e6:.1f} MB")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
