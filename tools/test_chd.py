#!/usr/bin/env python3
"""A .chd of a disc against the .cue it was made from, read by a decoder that is not ours.

  tools/test_chd.py GAME.cue GAME.chd [--lib LIBCHDR.so]

Every sector of every track is read with libchdr and compared with the .cue's files: the same
bytes, the error correction of the data sectors too. libchdr itself checks each block against its
CRC-16 and the map against its own. The two SHA-1 of the header are then checked here, as
`chdman verify` does. --lib: a libchdr, or any libretro core that has it inside (PicoDrive's,
Genesis Plus GX's); by default, the ones of a RetroPie install are tried.

The .chd: from the page, or from tools/make_chd.mjs, which is the same code.
"""
import argparse
import ctypes
import glob
import hashlib
import os
import re
import struct
import sys

SECTOR, SUBCODE = 2352, 96


def load(path):
    for p in [path] if path else glob.glob("/opt/retropie/libretrocores/lr-picodrive/*.so") + ["libchdr.so.0", "libchdr.so"]:
        try:
            lib = ctypes.CDLL(p)
            lib.chd_open
            break
        except (OSError, AttributeError):
            continue
    else:
        sys.exit("no libchdr: give one with --lib")
    lib.chd_open.argtypes = [ctypes.c_char_p, ctypes.c_int, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]
    lib.chd_read.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_void_p]
    lib.chd_get_metadata.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_uint32, ctypes.c_char_p, ctypes.c_uint32] + [ctypes.c_void_p] * 3
    return lib


def beside(cue, name):
    """the .cue's file, in capitals or not"""
    for n in os.listdir(os.path.dirname(cue) or "."):
        if n.lower() == name.lower():
            return os.path.join(os.path.dirname(cue), n)
    sys.exit(f"{name} is not beside {cue}")


def cue_tracks(cue):
    """[(path, first byte, sectors, bytes a sector, audio, swap, pause)], read on its own (not js/disc.js's way)"""
    files, tracks = [], []
    for line in open(cue, errors="replace"):
        if m := re.match(r'\s*FILE\s+"?([^"]+?)"?\s+(\w+)\s*$', line):
            files.append((beside(cue, m[1]), m[2]))
        elif m := re.match(r"\s*TRACK\s+\d+\s+(\S+)", line):
            tracks.append({"file": files[-1], "mode": m[1], "at": {}, "pregap": 0})
        elif m := re.match(r"\s*INDEX\s+(\d+)\s+(\d+):(\d+):(\d+)", line):
            if tracks[-1]["file"] != files[-1]:  # its sound is in the next file: the pause stays in the track before
                tracks[-1].update(file=files[-1], at={})
            tracks[-1]["at"][int(m[1])] = (int(m[2]) * 60 + int(m[3])) * 75 + int(m[4])
        elif m := re.match(r"\s*PREGAP\s+(\d+):(\d+):(\d+)", line):
            tracks[-1]["pregap"] = (int(m[1]) * 60 + int(m[2])) * 75 + int(m[3])
    out = []
    for k, t in enumerate(tracks):
        path, kind = t["file"]
        size = 2048 if t["mode"].endswith("/2048") else SECTOR
        start = min(t["at"].values())
        header = 0
        length = os.path.getsize(path)
        if kind == "WAVE":
            b = open(path, "rb").read(4096)
            header = b.index(b"data") + 8
            length = struct.unpack_from("<I", b, header - 4)[0]
        nxt = tracks[k + 1] if k + 1 < len(tracks) and tracks[k + 1]["file"] == t["file"] else None
        end = min(nxt["at"].values()) if nxt else length // size
        audio = t["mode"] == "AUDIO"
        out.append((path, header + start * size, end - start, size, audio, audio and kind != "MOTOROLA", t["at"][1] - start or t["pregap"]))
    return out


def swap(b):
    a = bytearray(b)
    a[0::2], a[1::2] = b[1::2], b[0::2]
    return bytes(a)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cue")
    ap.add_argument("chd")
    ap.add_argument("--lib")
    a = ap.parse_args()
    lib = load(a.lib)
    chd = ctypes.c_void_p()
    if err := lib.chd_open(a.chd.encode(), 1, None, ctypes.byref(chd)):
        sys.exit(f"chd_open: error {err}")
    head = open(a.chd, "rb").read(124)
    hunk_bytes, unit = struct.unpack(">II", head[56:64])
    hunks = struct.unpack(">Q", head[32:40])[0] // hunk_bytes
    sectors = hunk_bytes // unit
    assert head[16:32] == b"cdzlcdfl" + bytes(8) and sectors == 2, "not the blocks or the codecs the core wants"

    text = ctypes.create_string_buffer(300)
    meta = []
    while lib.chd_get_metadata(chd, 0x43485432, len(meta), text, 299, None, None, None) == 0:
        meta.append(text.value.decode())

    tracks = cue_tracks(a.cue)
    assert len(meta) == len(tracks), f"{len(meta)} tracks in the .chd, {len(tracks)} in the .cue"
    buf = ctypes.create_string_buffer(hunk_bytes)
    raw, hunk, checked = hashlib.sha1(), 0, 0
    for n, ((path, start, frames, size, audio, swapped, pause), m) in enumerate(zip(tracks, meta), 1):
        f = re.match(r"TRACK:(\d+) TYPE:(\S+) SUBTYPE:NONE FRAMES:(\d+) PREGAP:(\d+) PGTYPE:(\S+)", m)
        assert (int(f[1]), int(f[3]), int(f[4])) == (n, frames, pause), f"track {n}: {m}; the .cue says {frames} sectors, {pause} of pause"
        assert (f[2] == "AUDIO") == audio
        src = open(path, "rb")
        src.seek(start)
        for at in range(0, (frames + 3) // 4 * 4, sectors):
            if err := lib.chd_read(chd, hunk, buf):
                sys.exit(f"block {hunk} (track {n}): error {err}")
            raw.update(buf.raw)
            for i in range(sectors):
                got = buf.raw[i * unit:i * unit + SECTOR]
                want = src.read(size) if at + i < frames else b""
                want = (swap(want) if swapped else want).ljust(SECTOR, b"\0")
                if got != want or any(buf.raw[i * unit + SECTOR:(i + 1) * unit]):
                    sys.exit(f"DIFFERENT: track {n}, sector {at + i}")
                checked += at + i < frames
            hunk += 1
    assert hunk == hunks, f"{hunks} blocks in the .chd, {hunk} in its tracks"
    whole = hashlib.sha1(raw.digest() + b"".join(sorted(b"CHT2" + hashlib.sha1(m.encode() + b"\0").digest() for m in meta)))
    assert raw.digest() == head[64:84] and whole.digest() == head[84:104], "the SHA-1 of the header is not right"
    print(f"SAME: {len(tracks)} tracks, {checked} sectors, {hunks} blocks, both SHA-1")


if __name__ == "__main__":
    main()
