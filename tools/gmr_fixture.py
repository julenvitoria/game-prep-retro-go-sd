#!/usr/bin/env python3
"""A synthetic GameMaker Studio 1.x game, to test the GameMaker card without a real one.

  tools/gmr_fixture.py OUT.zip [--music-seconds N]

Writes a .zip as a Windows build comes: data.win (bytecode 14: a texture page and the sprite
parts on it, WAV effects, Ogg effects, Ogg music), an included image and text file,
and the runtime's .exe and .dll (which the packer leaves out). No code, so no keys beyond the
D-pad. Needs numpy, Pillow and soundfile (for the Ogg).
"""
import argparse
import io
import os
import struct
import tempfile
import zipfile

import numpy as np
from PIL import Image


SCRATCH = None              # beside the output (main sets it): never the system's /tmp


def wav(rate, ch, s):
    pcm = s.astype("<i2").tobytes()
    fmt = struct.pack("<HHIIHH", 1, ch, rate, rate * ch * 2, ch * 2, 16)
    return (b"RIFF" + struct.pack("<I", 4 + 8 + len(fmt) + 8 + len(pcm)) + b"WAVE" +
            b"fmt " + struct.pack("<I", len(fmt)) + fmt + b"data" + struct.pack("<I", len(pcm)) + pcm)


def ogg(rate, ch, secs, seed):
    import soundfile
    rng = np.random.default_rng(seed)
    t = np.arange(int(rate * secs)) / rate
    x = 0.3 * np.sin(2 * np.pi * (220 + 40 * seed) * t) * (1 + 0.5 * np.sin(t)) + 0.03 * rng.standard_normal(len(t))
    if ch == 2:
        x = np.stack([x, np.roll(x, 37) * 0.7], 1)
    # (to a file, a block at a time: libsndfile 1.2.2 crashes on long ones otherwise, as
    # pack.py's ogg_encode says)
    x = x.astype(np.float32)
    fd, path = tempfile.mkstemp(suffix=".ogg", dir=SCRATCH)
    os.close(fd)
    try:
        with soundfile.SoundFile(path, "w", rate, ch, format="OGG", subtype="VORBIS") as f:
            for i in range(0, len(x), 65536):
                f.write(x[i:i + 65536])
        return open(path, "rb").read()
    finally:
        os.remove(path)


def page():
    """a 128x64 texture page: a gradient, a 300-colour patch (quantized), a translucent one"""
    a = np.zeros((64, 128, 4), np.uint8)
    a[:, :64, 0] = np.arange(64)[None, :] * 4
    a[:, :64, 1] = np.arange(64)[:, None] * 4
    a[:, :64, 3] = 255
    a[:32, 64:96] = [200, 50, 50, 255]
    a[32:, 64:96, :3] = [20, 200, 120]
    a[32:, 64:96, 3] = np.arange(32)[:, None] * 8
    b = io.BytesIO()
    Image.fromarray(a).save(b, "PNG")
    return b.getvalue()


def data_win(music_seconds):
    chunks = []          # (tag, body builder taking the chunk's absolute body offset)

    def fixed(tag, body):
        chunks.append((tag, lambda o, b=body: b))

    # GEN8: debug byte, bytecode 14, then pointers (0: no string) and the window size
    gen = bytearray(0x48)
    gen[1] = 14
    struct.pack_into("<II", gen, 0x3C, 320, 240)
    fixed("GEN8", bytes(gen))
    for t in ("OPTN", "STRG", "SPRT", "BGND", "SCPT", "OBJT", "ROOM", "CODE", "VARI", "FUNC"):
        fixed(t, b"")
    # TPAG: one entry list; the entries follow the pointer list
    tpags = [(0, 0, 64, 64, 0, 0, 64, 64, 64, 64, 0), (64, 0, 32, 64, 0, 0, 32, 64, 32, 64, 0),
             (0, 0, 32, 32, 0, 0, 64, 64, 64, 64, 0)]

    def tpag(o):
        head = 4 + 4 * len(tpags)
        return struct.pack(f"<I{len(tpags)}I", len(tpags), *[o + head + 22 * i for i in range(len(tpags))]) + \
            b"".join(struct.pack("<11H", *t) for t in tpags)
    chunks.append(("TPAG", tpag))
    png = page()

    chunks.append(("TXTR", lambda o: struct.pack("<II", 1, o + 8) + struct.pack("<II", 0, o + 16) + png))
    rng = np.random.default_rng(5)
    sounds = [wav(44100, 2, (rng.standard_normal((4410, 2)) * 3000).astype(np.int16)),
              wav(22050, 1, (np.sin(np.arange(11025) / 7) * 9000).astype(np.int16)),
              ogg(44100, 1, 1.5, 1), ogg(32000, 2, 12, 3)]
    # the music, in tracks of at most 3 minutes, as a game has it
    left, k = music_seconds, 0
    while left > 0:
        sounds.append(ogg(44100, 2, min(left, 180), 4 + k))
        left -= 180
        k += 1

    def audo(o):
        head = 4 + 4 * len(sounds)
        out, at = b"", []
        for s in sounds:
            at.append(o + head + len(out))
            out += struct.pack("<I", len(s)) + s
            out += b"\0" * (-len(out) % 4)
        return struct.pack(f"<I{len(sounds)}I", len(sounds), *at) + out
    chunks.append(("AUDO", audo))

    d = bytearray(b"FORM\0\0\0\0")
    for tag, build in chunks:
        body = build(len(d) + 8)
        body += b"\0" * (-len(body) % 4)
        d += tag.encode() + struct.pack("<I", len(body)) + body
    struct.pack_into("<I", d, 4, len(d) - 8)
    return bytes(d)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("out")
    p.add_argument("--music-seconds", type=float, default=30,
                   help="the music's length (in tracks of 3 minutes at most); over 3270 s its ADPCM "
                        "would pass gmr_prep.py's 36 MB, so it is re-encoded as Ogg instead")
    a = p.parse_args()
    global SCRATCH
    SCRATCH = os.path.dirname(os.path.abspath(a.out))
    icon = io.BytesIO()
    Image.fromarray(np.full((8, 8, 4), [255, 200, 0, 255], np.uint8)).save(icon, "PNG")
    with zipfile.ZipFile(a.out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("Fixture Game/data.win", data_win(a.music_seconds))
        z.writestr("Fixture Game/Fixture Game.exe", b"MZ" + b"\0" * 62)
        z.writestr("Fixture Game/D3DX9_43.dll", b"MZ" + b"\0" * 62)
        z.writestr("Fixture Game/fonts/sheet.png", icon.getvalue())
        z.writestr("Fixture Game/lang/en.txt", "HELLO=Hello\n")
    print(a.out)


if __name__ == "__main__":
    main()
