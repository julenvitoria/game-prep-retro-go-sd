#!/usr/bin/env python3
"""Write a smaller copy of an OpenBOR .PAK for a first console test.

usage: pakslim.py <in.pak> <out.pak> [--unused] [--drop PREFIX]... [--keep NAME]...

Every entry whose lower-case name starts with a --drop prefix is left out,
unless it is named by a --keep. Writing the whole BOR pack (63 MB, 43 of
them music) to the console's card over the debug probe takes most of a
test slot; a title-and-level-1 test needs a few tracks and scenes.
The flash image must then be made from the slim pack (its directory holds
the pack's offsets).

--unused leaves out the music, scenes, characters and level backgrounds that
nothing in the game names: whatever cannot be reached from its level order, its
models and its scripts. Some packs carry those of another edition."""
import re, struct, sys

ROOTS = ('data/levels.txt', 'data/models.txt', 'data/menu.txt', 'data/video.txt', 'data/script.txt', 'data/select.txt',
         'data/lifebar.txt', 'data/scenes/logo.txt', 'data/scenes/intro.txt', 'data/scenes/howto.txt', 'data/scenes/gameover.txt')
ENDS = ('', '.gif', '.png', '.pcx', '.bmp', '.bor', '.ogg', '.wav', '.txt', '.act', '.c', '.h')
MUSIC = ('menu', 'remix', 'complete', 'gameover')       # data/music/<these>: the engine's own


def reached(files):
    """every entry named, directly or not, by the texts the engine starts from"""
    seen, todo = set(), [n for n in files if n in ROOTS or n.startswith('data/scripts/') or
                         any(n == f'data/music/{m}{e}' for m in MUSIC for e in ('.bor', '.ogg'))]
    while todo:
        n = todo.pop()
        if n in seen: continue
        seen.add(n)
        if not n.endswith(('.txt', '.c', '.h')): continue
        for line in files[n]().decode('latin-1').lower().replace('\\', '/').splitlines():
            for w in re.split(r'[\s"\'(),;]+', line if n.endswith('.txt') is False else line.split('#')[0]):
                todo += [w + e for e in ENDS if w + e in files]
    return seen


def main(argv):
    src, dst = argv[0], argv[1]
    drop, keep, unused, i = [], set(), False, 2
    while i < len(argv):
        if argv[i] == '--unused': unused = True; i -= 1
        elif argv[i] == '--drop': drop.append(argv[i + 1].lower())
        elif argv[i] == '--keep': keep.add(argv[i + 1].lower())
        else: raise SystemExit('unknown option ' + argv[i])
        i += 2
    pak = open(src, 'rb')                      # read as it is needed: it can be bigger than the memory at hand

    def read(at, size):
        pak.seek(at)
        return pak.read(size)
    head = read(0, 8)                          # magic, version
    if head[:4] != b'PACK':
        raise SystemExit('not a PACK file')
    end = pak.seek(-4, 2)
    at = struct.unpack('<I', pak.read(4))[0]
    names, p, entries = read(at, max(end - at, 0)), 0, []
    while p + 12 <= len(names):
        ln, start, size = struct.unpack_from('<III', names, p)
        if ln == 0:
            break
        raw = names[p + 12:p + ln]
        entries.append((ln, start, size, raw, raw.split(b'\0')[0].decode('latin-1').lower().replace('\\', '/')))
        p += ln
    if unused:
        files = {n: lambda a=start, b=size: read(a, b) for ln, start, size, raw, n in entries}
        if 'data/levels.txt' not in files:
            raise SystemExit('no data/levels.txt: normalise the names first (paknorm.py)')
        seen = reached(files)
        # what is straight in data/bgs (title, select, hiscore...) the engine takes by name
        gone = sorted(n for n in files if n not in seen and n not in keep and
                      (n.startswith(('data/music/', 'data/scenes/', 'data/chars/')) or re.match('data/bgs/[^/]+/', n)))
        where = lambda n: '/'.join(n.split('/')[:3 if n.count('/') > 2 else 2])
        for d in sorted({where(n) for n in gone}):
            print(f"  unused in {d}: {sum(where(n) == d for n in gone)} of {sum(where(n) == d for n in files)} files")
        drop += [n + '\0' for n in gone]
    table, kept = bytearray(), []
    left, to = 0, len(head)
    for ln, start, size, raw, name in entries:
        if any((name + '\0').startswith(d) for d in drop) and name not in keep:
            left += size
        else:
            size = max(0, min(size, end + 4 - start))
            table += struct.pack('<III', ln, to, size) + raw
            to += size
            kept.append((start, size))
    with open(dst, 'wb') as out:
        out.truncate(to + len(table) + 4)
        out.write(head)
        for start, size in kept:
            for at in range(start, start + size, 1 << 20):
                out.write(read(at, min(1 << 20, start + size - at)))
        out.write(table + struct.pack('<I', to))   # no end record: the table runs to the last 4 bytes
    print(f'{len(kept)} files, {to + len(table) + 4} bytes -> {dst} ({left} bytes left out)')

if __name__ == '__main__':
    main(sys.argv[1:])
