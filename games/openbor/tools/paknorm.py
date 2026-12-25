#!/usr/bin/env python3
"""Normalise an OpenBOR .PAK name table for the rofl0r-based engine.

The engine sanitises every lookup to lower case with '/' and compares it
byte for byte, so old packs (BOR 1.0029, most 3.0 mods) with names like
DATA\\SPRITES\\FONT.GIF are not found. This rewrites each entry name in
place (same length, so no offset changes) and writes a new file.

usage: paknorm.py <in.pak> <out.pak>
"""
import shutil, struct, sys

def main(src, dst):
    with open(src, 'rb') as f, open(dst, 'wb') as out:
        if f.read(4) != b'PACK':
            raise SystemExit('not a PACK file')
        end = f.seek(-4, 2)
        tail = f.read(4)
        table = struct.unpack('<I', tail)[0]
        f.seek(table)
        names = bytearray(f.read(max(end - table, 0)))
        p = n = 0
        while p + 12 <= len(names):
            ln = struct.unpack_from('<I', names, p)[0]
            if ln == 0:
                break
            for i in range(p + 12, min(p + ln, len(names))):
                c = names[i]
                if c == 0:
                    break
                if c == 0x5C:
                    names[i] = 0x2F
                elif 0x41 <= c <= 0x5A:
                    names[i] = c + 0x20
            p += ln
            n += 1
        # the files as they are, a megabyte at a time (a pack can be bigger than the memory at hand)
        out.truncate(end + 4)
        f.seek(0)
        shutil.copyfileobj(f, out, 1 << 20)
        out.seek(min(table, end))
        out.write(names + tail)
    print(f'{n} names normalised -> {dst}')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
