#!/usr/bin/env python3
"""js/7z.js against 7-Zip: archives of every kind, opened by the page's code and compared.

  tools/test_7z.py [KIND ...]        (needs Node 20 or later, and 7z)

Files of all sorts (text, programs, sound, noise, empty ones, names in other scripts) are packed
with each method of 7-Zip that the page knows. The .zip js/7z.js makes of the .7z is read here
with Python's zipfile and must hold the same files. The methods it does not know, a password and
damaged files must be refused.
"""
import array
import hashlib
import math
import os
import random
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GOOD = {
    "default": "", "ultra": "-mx=9", "fastest": "-mx=1", "stored": "-mx=0", "not-solid": "-ms=off", "no-filter": "-mf=off",
    "lzma": "-m0=LZMA", "lzma-big": "-m0=LZMA:d=32m:fb=273", "lzma-4k": "-m0=LZMA:d=4k", "lzma-lc8": "-m0=LZMA:lc=8:lp=0:pb=4",
    "lzma-lp4": "-m0=LZMA:lc=0:lp=4:pb=0", "lzma2-64k": "-m0=LZMA2:d=64k", "lzma2-5m": "-m0=LZMA2:d=5m", "lzma2-lp2": "-m0=LZMA2:lc=2:lp=2:pb=1",
    "lzma2-blocks": "-m0=LZMA2:c=1m -mmt=4", "bcj": "-m0=BCJ -m1=LZMA2", "bcj-lzma": "-m0=BCJ -m1=LZMA:d=64k", "bcj-stored": "-m0=BCJ",
    "bcj2": "-m0=BCJ2 -m1=LZMA:d=8m -m2=LZMA:d=512k:lc=0 -m3=LZMA:d=512k:lc=0 -mb0:1 -mb0s1:2 -mb0s2:3",
    "delta4": "-m0=Delta:4 -m1=LZMA2", "delta2-stored": "-m0=Delta:2 -m1=Copy", "plain-header": "-mhc=off",
}
BAD = {"password": "-pabc", "password-names": "-pabc -mhe=on", "ppmd": "-m0=PPMd", "bzip2": "-m0=BZip2", "deflate": "-m0=Deflate", "arm": "-m0=ARM -m1=LZMA2"}

NODE = """
import { readFileSync, writeFileSync } from "node:fs";
const { toZip } = await import(process.argv[1] + "/js/7z.js"), { Store } = await import(process.argv[1] + "/js/scratch.js");
const b = readFileSync(process.argv[2]);
try {
  const zip = await toZip((from, to) => new Uint8Array(b.subarray(from, to)), b.length, new Store(), () => {});
  writeFileSync(process.argv[3], Buffer.from(await zip.arrayBuffer()));
} catch (e) { console.log(e.message); process.exitCode = 3; }
"""


def make_files(to):
    r = random.Random(5)
    os.makedirs(os.path.join(to, "folder/inside"))
    text = b"".join(open(os.path.join(ROOT, "js", n), "rb").read() for n in ("app.js", "disc.js", "chd.js"))
    sound = array.array("h", (int(9000 * math.sin(i / 40) + 5000 * math.sin(i / 7.3) + r.randrange(-200, 200)) for i in range(400000)))
    pieces = [lambda: text[(k := r.randrange(len(text))):k + r.randrange(1, 3000)], lambda: r.randbytes(200), lambda: bytes(r.randrange(400))]
    files = {
        "text.txt": text * 3, "noise.bin": r.randbytes(1_500_000), "zeros.bin": bytes(3_000_000), "one.bin": b"x", "empty.txt": b"",
        "mixed.bin": b"".join(r.choice(pieces)() for _ in range(3000)), "sound.raw": sound.tobytes(),
        "program.exe": open(os.path.realpath(sys.executable), "rb").read(), "folder/ñandú ¡é!.txt": text[:5000],
        "folder/inside/日本語.bin": r.randbytes(777), "folder/empty": b"",
        **{f"folder/small{k:03}.txt": text[k * 50:k * 50 + r.randrange(900)] for k in range(200)},
    }
    for n, b in files.items():
        with open(os.path.join(to, n), "wb") as f:
            f.write(b)
    return {n: hashlib.sha1(b).hexdigest() for n, b in files.items()}


def main():
    only, tmp, wrong = sys.argv[1:], tempfile.mkdtemp(prefix=".test-7z-", dir=ROOT), 0
    path = lambda n: os.path.join(tmp, n)

    def opened(archive):
        """-> its files, or why not"""
        r = subprocess.run(["node", "--input-type=module", "-e", NODE, ROOT, archive, path("out.zip")], capture_output=True, text=True)
        if r.returncode == 3:
            return r.stdout.strip()
        if r.returncode:
            sys.exit(r.stderr)
        with zipfile.ZipFile(path("out.zip")) as z:
            return f"{z.testzip()} damaged in the .zip" if z.testzip() else {i.filename: hashlib.sha1(z.read(i)).hexdigest() for i in z.infolist()}

    def tell(kind, right, what):
        nonlocal wrong
        wrong += not right
        print(f"{'ok   ' if right else 'WRONG'} {kind:15} {what if isinstance(what, str) else f'{len(what)} files'}")

    try:
        os.mkdir(path("files"))
        files = make_files(path("files"))
        for kind, options in {**GOOD, **BAD}.items():
            if only and kind not in only:
                continue
            subprocess.run(["7z", "a", "-bd", "-y", *options.split(), path(f"{kind}.7z"), "."], cwd=path("files"), check=True, capture_output=True)
            got = opened(path(f"{kind}.7z"))
            tell(kind, got == files if kind in GOOD else isinstance(got, str), got)
            if kind == "default":
                whole = open(path("default.7z"), "rb").read()
                for name, b in {"cut": whole[:len(whole) // 2], "a byte changed": whole[:99999] + bytes([whole[99999] ^ 1]) + whole[100000:], "only its start": whole[:32]}.items():
                    with open(path("bad.7z"), "wb") as f:
                        f.write(b)
                    got = opened(path("bad.7z"))
                    tell(name, isinstance(got, str), got)
            os.remove(path(f"{kind}.7z"))
    finally:
        shutil.rmtree(tmp)
    sys.exit(f"{wrong} wrong" if wrong else 0)


main()
