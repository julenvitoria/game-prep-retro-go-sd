#!/usr/bin/env python3
"""Make the retro-go launcher's cover for an OpenBOR .PAK from its own title screen.

usage: pakcover.py <in.pak> <out.img> [--from NAME|PICTURE] [--size WxH]

Copy the result to /covers/openbor/<name>.img, <name> being the pack's file
name without .pak (bor.pak -> /covers/openbor/bor.img).

The launcher takes a baseline 4:2:0 JPEG of up to 10 KB; the default 128x96
keeps the screen's 4:3 and is a whole number of JPEG blocks. The picture is
data/bgs/title.gif; --from names another one of the pack, or a file.
Needs Pillow."""
import io, os, struct, sys
from PIL import Image

LIMIT = 10 * 1024


def find(pak, want):
    with open(pak, 'rb') as f:
        if f.read(4) != b'PACK':
            raise SystemExit('not a PACK file')
        end = f.seek(-4, 2)
        f.seek(struct.unpack('<I', f.read(4))[0])
        while f.tell() + 12 <= end:
            ln, start, size = struct.unpack('<III', f.read(12))
            if ln == 0:
                break
            name = f.read(ln - 12).split(b'\0')[0].decode('latin-1').lower().replace('\\', '/')
            if name == want:
                f.seek(start)
                return f.read(size)
    return None


def main(argv):
    names, src, size = [], 'data/bgs/title.gif', (128, 96)
    i = 0
    while i < len(argv):
        if argv[i] == '--from': src = argv[i + 1]; i += 2
        elif argv[i] == '--size': size = tuple(int(x) for x in argv[i + 1].lower().split('x')); i += 2
        else: names.append(argv[i]); i += 1
    if len(names) != 2:
        raise SystemExit(__doc__)
    if size[0] > 186 or size[1] > 100:
        raise SystemExit('the launcher draws covers of up to 186x100')
    data = open(src, 'rb').read() if os.path.isfile(src) else find(names[0], src.lower())
    if data is None:
        raise SystemExit(f'{src} is not in {names[0]}: name another picture with --from')
    im = Image.open(io.BytesIO(data)).convert('RGB').resize(size, Image.LANCZOS)
    for q in range(92, 20, -4):
        out = io.BytesIO()
        im.save(out, 'JPEG', quality=q, subsampling='4:2:0', progressive=False, optimize=False)
        if len(out.getvalue()) <= LIMIT:
            break
    else:
        raise SystemExit('does not fit in 10 KB')
    with open(names[1], 'wb') as f:
        f.write(out.getvalue())
    print(f'{names[1]}: {size[0]}x{size[1]}, {len(out.getvalue())} bytes, quality {q}')


if __name__ == '__main__':
    main(sys.argv[1:])
