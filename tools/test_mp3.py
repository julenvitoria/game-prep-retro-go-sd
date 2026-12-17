#!/usr/bin/env python3
"""js/mp3.js against ffmpeg: .mp3 files of every kind a disc's music may come in, sample by sample.

  tools/test_mp3.py [FILE.mp3 ...]        (needs Node 20 or later, ffmpeg, and lame without FILE)

Without one, a made-up piece (notes, noise, silence, clipping) is encoded with lame in each of its
ways. No sample may differ from ffmpeg's by more than 1, the length must be the same (and the
original's, when lame's note says it), and reading by pieces of any size must give the same
bytes. What is not at 44.1 kHz must be refused.
"""
import array
import math
import os
import random
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GOOD = {
    "128": "-b 128", "192 joint": "-b 192 -m j", "320": "-b 320", "32": "-b 32 --resample 44.1", "128 stereo": "-b 128 -m s", "160 forced": "-b 160 -m f",
    "256 dual": "-b 256 -m d", "V0": "-V 0", "V9": "-V 9 --resample 44.1", "average 190": "--abr 190", "mono": "-b 96 -m m", "CRC": "-b 160 -p",
    "no note": "-b 192 -t", "no reservoir": "-b 128 --nores",
}
BAD = {"48 kHz": "-b 128 --resample 48", "22 kHz": "-b 64 --resample 22.05", "free format": "--freeformat -b 200"}

NODE = """
import { openAsBlob, writeFileSync } from "node:fs";
const { mp3Index, Mp3 } = await import(process.argv[1] + "/js/mp3.js");
const blob = await openAsBlob(process.argv[2]), index = await mp3Index(blob);
if (!index) process.exit(3);
const mp3 = new Mp3(blob, index);
const read = async (sectors) => { const all = []; for (let p = 0; p < mp3.size; p += sectors * 2352) all.push(Buffer.from(await mp3.slice(p, p + sectors * 2352).arrayBuffer())); return Buffer.concat(all); };
const all = await read(256);
if (all.length !== mp3.size) throw new Error(`${all.length} bytes, not ${mp3.size}`);
for (const n of [5, 7, 100000]) if (!all.equals(await read(n))) throw new Error(`by pieces of ${n} sectors, other bytes`);
writeFileSync(process.argv[3], all.subarray(0, index.samples * 4));
"""


def piece():
    """12 seconds, 16-bit stereo"""
    r, out = random.Random(3), array.array("h")
    for k in range(48):
        notes = [(r.uniform(60, 5000), r.uniform(1000, 9000), r.random()) for _ in range(r.randrange(1, 6))]
        noise, gain = r.choice((0, 0, 100, 4000)), 0 if k % 12 == 5 else 5 if k % 12 == 9 else 1
        for i in range(11025):
            fade = math.exp(-i / 6000)
            x = [sum(a * fade * math.sin(f * i / 7018.7 + 3 * p) for f, a, p in notes) * side for side in (1, r.choice((0.5, 0.5)))]
            out.extend(max(-32768, min(32767, int(gain * (v + r.uniform(-noise, noise))))) for v in x)
    return out


def main():
    files, tmp, wrong = sys.argv[1:], tempfile.mkdtemp(prefix=".test-mp3-", dir=ROOT), 0
    path = lambda n: os.path.join(tmp, n)

    def check(kind, mp3, good=True, length=None):
        nonlocal wrong
        r = subprocess.run(["node", "--input-type=module", "-e", NODE, ROOT, mp3, path("ours.raw")], capture_output=True, text=True)
        if r.returncode:
            right, what = not good and r.returncode == 3, "refused" if r.returncode == 3 else r.stderr.strip()[-300:]
        else:
            subprocess.run(["ffmpeg", "-y", "-v", "quiet", "-i", mp3, "-f", "s16le", path("ffmpeg.raw")], check=True)
            a, b = (array.array("h", open(path(n), "rb").read()) for n in ("ours.raw", "ffmpeg.raw"))
            if len(a) == 2 * len(b):                     # (mono: the same on both sides)
                b = array.array("h", (x for x in b for _ in "LR"))
            most = max(map(abs, map(int.__sub__, a, b)), default=0)
            right = good and most <= 1 and len(a) == len(b) and length in (None, len(a) // 2)
            what = f"{len(a) // 2} samples (ffmpeg {len(b) // 2}), {most} at most between them"
        wrong += not right
        print(f"{'ok   ' if right else 'WRONG'} {kind:14} {what}")

    try:
        if files:
            for f in files:
                check(os.path.basename(f), f)
        else:
            pcm = piece()
            with open(path("piece.raw"), "wb") as f:
                pcm.tofile(f)
            subprocess.run(["ffmpeg", "-y", "-v", "quiet", "-f", "s16le", "-ar", "44100", "-ac", "2", "-i", path("piece.raw"), path("piece.wav")], check=True)
            for kind, options in {**GOOD, **BAD}.items():
                subprocess.run(["lame", "--quiet", *options.split(), path("piece.wav"), path("x.mp3")], check=True)
                # (at 32 kbps a frame has no room for the note)
                check(kind, path("x.mp3"), kind in GOOD, None if kind in ("no note", "32") else len(pcm) // 2)
    finally:
        shutil.rmtree(tmp)
    sys.exit(f"{wrong} wrong" if wrong else 0)


main()
