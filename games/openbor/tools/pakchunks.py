#!/usr/bin/env python3
"""Cut a game's image in pieces, so that the console copies to its flash only
what each screen needs: what every one of them uses when the game is opened, a
character when it is chosen, and what a level brings the first time it is played.

usage: pakchunks.py <game.pak> <game.gnw> [out.gnw] [-v]

The image is the one openbor_mkimage makes from the same pack (written over if
there is no out.gnw). Nothing in it changes but its place: the pieces come one
after another, each a whole number of 64 KB blocks (what the flash erases at
once), with a table of them and of what each level and each playable character
needs (port/common/gnw_image.h).

What belongs together is read from the game's own texts: a level needs its
file, the models it names, and those that these and their scripts name in turn,
with all their pictures and sounds. What a script makes up as it runs cannot be
seen here: the console copies it when it is asked for."""
import collections, os, re, struct, sys, zlib

BLOCK = 64 << 10                # the flash's erase block
LEAST, MOST = 512 << 10, 1 << 20        # levels share a piece until it has this much; a bigger one is cut
SMALL = 32 << 10                # a model of no known owner up to this size goes with what is common
MAX_PIECES = 240                # RETRO-GO keeps count of 255 files handed out in one go, and there are others
MAGIC, OLD, NEW = 0x4E47424F, 4, 5
HEAD, ENTRY, FILE = struct.Struct('<8I'), struct.Struct('<5I4h2HB3x'), struct.Struct('<5I')
PIECES, PIECE, NEED = struct.Struct('<8I'), struct.Struct('<3I'), struct.Struct('<9I')

# what the engine asks for by name, whatever the game (openbor.c)
OWN = ['data/bgs/' + n for n in 'complete hiscore loading loading2 logo select title titleb unlockbg'.split()] + \
      ['data/sounds/' + n for n in '1up beat1 beep beep2 bike block fall get go indirect jump money punch timeover'.split()]
OWN_MODELS = 'flash bflash dust bdust ldust jdust'.split()
MENUS = ['data/' + n + '.txt' for n in 'levels lifebar menu models script select video videopc'.split()]


class Pack:
    """the game's pack, read as it is needed: it can be bigger than the memory at hand"""

    def __init__(self, path):
        self.f = open(path, 'rb')
        if self.f.read(4) != b'PACK':
            raise SystemExit('not an OpenBOR pack')
        self.size = self.f.seek(0, 2)
        at = struct.unpack('<I', self.read(self.size - 4, 4))[0]
        d, p = self.read(at, self.size - 4 - at), 0
        self.files = {}         # name -> (offset, size); of two with one name, the first
        while p + 12 <= len(d):
            n, start, size = struct.unpack_from('<3I', d, p)
            if not n:
                break
            self.files.setdefault(d[p + 12:p + n].split(b'\0')[0].decode('latin-1').lower().replace('\\', '/'), (start, size))
            p += n

    def read(self, at, size):
        self.f.seek(at)
        return self.f.read(max(size, 0))


class Item:
    """one thing of the image: a picture, a sound, a text"""
    __slots__ = 'entry', 'name', 'plain', 'at', 'size', 'pal', 'total'

    def __init__(self, entry, name, at, size, pal):
        self.entry, self.name, self.at, self.size, self.pal = entry, name, at, size, pal
        self.plain = name.lower().replace('\\', '/').lstrip('=%').split('|')[0].split('#')[0]
        self.total = (size + 3 & ~3) + (768 if pal else 0)

    folder = property(lambda self: self.plain.rpartition('/')[0])


def image(d):
    """header, entries, files and items of an image in one piece"""
    h = HEAD.unpack_from(d)
    if h[0] != MAGIC or h[3] != len(d):
        raise SystemExit('not an image made by openbor_mkimage')
    if h[1] != OLD:
        raise SystemExit('this image is already in pieces' if h[1] == NEW else f'an image of format {h[1]}: make it again')
    name = lambda o: d[o:d.index(b'\0', o)].decode('latin-1')
    entries = [list(ENTRY.unpack_from(d, HEAD.size + ENTRY.size * i)) for i in range(h[2])]
    files = [list(FILE.unpack_from(d, h[6] + FILE.size * i)) for i in range(h[5])]
    items = [Item(e, name(e[1]), e[2], e[3], e[4]) for e in entries] + [Item(f, name(f[1]), f[4], f[3], 0) for f in files if f[4]]
    return h, entries, files, items


class Game:
    """what each part of a game needs, from its texts"""

    def __init__(self, pak, gnw, items):
        self.pak, self.gnw, self.files, self.items = pak, gnw, pak.files, items
        self.named = collections.defaultdict(set)
        for i, it in enumerate(items):
            if it.name[0] != '^':
                self.named[it.plain].add(i)
                self.named[it.plain.rpartition('.')[0] or it.plain].add(i)
        self.models, self.order, self.seen = {}, [], {}
        self.tables = collections.defaultdict(set)      # the blend tables of each palette
        for i, it in enumerate(items):
            if it.name[0] == '^':
                self.tables[it.name[:17]].add(i)
        for w in map(str.split, self.text('data/models.txt').split('\n')):
            if len(w) >= 3 and w[0] in ('load', 'know'):
                self.models.setdefault(w[1], []).append(w[2])           # one name may be two models'
                if w[0] == 'load' and w[1] not in self.order:
                    self.order.append(w[1])
        self.players = [m for m in self.order if re.search(r'^\s*type\s+player\b', self.text(self.models[m][0]), re.M)]
        self.levels = []
        for w in map(str.split, self.text('data/levels.txt').split('\n')):
            if len(w) >= 2 and w[0] == 'file' and w[1] in self.files and w[1] not in self.levels:
                self.levels.append(w[1])

    def text(self, n):
        if n not in self.files:
            return ''
        at, size = self.files[n]
        return re.sub(r'[ \t]*#[^\n]*', '', self.pak.read(at, size).decode('latin-1').replace('\r', '\n').replace('\\', '/')).lower()

    def names(self, n):
        """of one text: the items, the models and the other texts it names"""
        if n not in self.seen:
            items, models, texts = set(), set(), set()
            script = n.endswith(('.c', '.h'))
            for line in self.text(n).split('\n'):
                w = re.findall(r'"([^"]*)"', line)
                if not script:          # a character's text may have scripts in it
                    w = line.split() + w
                if not script and w and w[0] in ('name', 'alias'):
                    continue
                if w and w[0] == 'palette' and len(w) > 1 and self.files.get(w[1], (0, 0))[1] >= 768:
                    items |= self.tables.get(self.table(bytes(3) + self.pak.read(self.files[w[1]][0] + 3, 765)), set())
                for i, x in enumerate(w):
                    x = x.strip('"').split('|')[0]
                    items |= self.named.get(x, set())
                    if x in self.files and x.endswith(('.txt', '.c', '.h')):
                        texts.add(x)
                    if x in self.models and (script or i):
                        models.add(x)
            self.seen[n] = items, models, texts
        return self.seen[n]

    def all(self, *start):
        """the items of some texts and of all they lead to"""
        done, todo, items = set(), list(start), set()
        while todo:
            n = todo.pop()
            if n in done or n in ('data/models.txt', 'data/levels.txt'):
                continue
            done.add(n)
            i, models, texts = self.names(n)
            items |= i
            todo += [p for m in models for p in self.models[m]] + list(texts)
        return items

    def model(self, m):
        return self.all(*self.models.get(m, []))

    def parts(self):
        """what is common, what each player and each level needs"""
        players = {m: self.model(m) for m in self.players}
        levels = {n: self.all(n) for n in self.levels}
        common = {i for i, it in enumerate(self.items) if it.plain.endswith('.txt') or it.folder in ('data/sprites', 'data/fonts')}
        for n in OWN:
            common |= self.named.get(n, set())
        for n in MENUS:
            common |= self.names(n)[0]
        for m in OWN_MODELS + [m for m in self.order if m not in self.players]:
            common |= self.model(m)
        used = collections.Counter(i for s in levels.values() for i in s)
        common |= {i for i in used if used[i] >= 2 and self.items[i].folder == 'data/sounds'}
        # a small model that nothing names (the engine or a script makes its name up):
        # else its two pictures bring a whole piece in the middle of a fight
        named = common.union(*players.values(), *levels.values())
        for m in self.models:
            own = self.model(m) - named
            if sum(self.items[i].total for i in own) <= SMALL:
                common |= own
        # a palette's blend tables go with the backgrounds that have it
        # (names() has put those of a level's "palette" lines in it), the rest are common
        if self.tables:
            for i, it in enumerate(self.items):
                k = self.palette(it)
                if k in self.tables:
                    for s in (common, *players.values(), *levels.values()):
                        if i in s:
                            s |= self.tables[k]
            common |= set().union(*self.tables.values()) - named - set().union(*players.values(), *levels.values())
        return common, players, levels

    def palette(self, it):
        """the name of the tables of a background's palette"""
        if it.name[0] != '=' or not it.pal:
            return None
        at, size = self.files.get('data/pal.act', (0, 0))       # its first 128 colours go over every level's
        own = bytes(3) + self.pak.read(at + 3, 381) if size >= 768 else b''
        return self.table(own + self.gnw[it.pal + len(own):it.pal + 768])

    @staticmethod
    def table(pal):
        """as gnw_image_table_name(), without its last digit"""
        a, b = 2166136261, 5381
        for c in pal:
            a = (a ^ c) * 16777619 & 0xFFFFFFFF
            b = b * 33 + c & 0xFFFFFFFF
        return f'^{a:08x}{b:08x}'


def layout(items, index, common, players, levels):
    """the pieces, each a list of items, and how many each group needs of them: {name: set of pieces}"""
    pieces, where, now, size = [], {}, [], index
    used = collections.Counter(i for s in levels.values() for i in s)

    def close():
        nonlocal now, size
        if size:
            pieces.append(now)
            now, size = [], 0

    def add(group, key):
        nonlocal size
        left = sorted((i for i in group if i not in where), key=key)
        while left:
            late = []
            for i in left:
                if size and size + items[i].total > MOST:
                    late.append(i)          # a smaller one may still fit
                    continue
                where[i] = len(pieces)
                now.append(i)
                size += items[i].total
            if late:
                close()
            left = late

    folder = lambda i: (items[i].folder, items[i].name)
    add(common, folder)
    close()
    for s in players.values():
        add(s, folder)
        close()
    for s in levels.values():
        add(s, lambda i: (-min(used[i], 3), *folder(i)))        # first what other levels use too
        if size >= LEAST:
            close()
    close()
    add(range(len(items)), folder)          # what nobody names
    close()
    first = {where[i] for i in common} | {0}
    needs = {'': first}
    needs.update(('@' + m, {where[i] for i in s} - first) for m, s in players.items())
    needs.update((n, {where[i] for i in s} - first) for n, s in levels.items())
    return pieces, needs


def cut(pak, d):
    """the image d, in pieces"""
    h, entries, files, items = image(d)
    game = Game(pak, d, items)
    parts = game.parts()
    needs_n = 1 + len(parts[1]) + len(parts[2])
    names, spot = bytearray(), {}

    def name(n):
        if n not in spot:
            spot[n] = len(names)
            names.extend(n.encode('latin-1') + b'\0')
        return spot[n]
    text = lambda o: d[o:d.index(b'\0', o)].decode('latin-1')
    entry_names, file_names = [name(text(e[1])) for e in entries], [name(text(f[1])) for f in files]
    need_names = [name(n) for n in ['', *('@' + m for m in parts[1]), *parts[2]]]
    fixed = HEAD.size + PIECES.size + ENTRY.size * len(entries) + FILE.size * len(files) + NEED.size * needs_n + len(names) + 3 & ~3
    pieces, needs = layout(items, fixed + PIECE.size * 256, *parts)
    if len(pieces) > MAX_PIECES:
        raise SystemExit(f'{len(pieces)} pieces: too many')
    index = fixed + PIECE.size * len(pieces)
    out, table = bytearray(index), []
    for k, piece in enumerate(pieces):
        start = len(out) if k else 0
        for i in piece:
            it = items[i]
            at = len(out) if it.size else 0         # an empty picture: nothing is read there
            out += d[it.at:it.at + it.size] + bytes(-it.size & 3)
            if len(it.entry) == FILE.size // 4:
                it.entry[4] = at
            else:
                it.entry[2] = at
                if it.pal:
                    it.entry[4] = len(out)
                    out += d[it.pal:it.pal + 768]
        out += b'\xff' * (-(len(out) - start) % BLOCK)
        table.append((start, len(out) - start))
    at_pieces = HEAD.size
    at_entries = at_pieces + PIECES.size + PIECE.size * len(pieces)
    at_files = at_entries + ENTRY.size * len(entries)
    at_needs = at_files + FILE.size * len(files)
    at_names = at_needs + NEED.size * needs_n
    for i, e in enumerate(entries):
        e[1] = at_names + entry_names[i]
        ENTRY.pack_into(out, at_entries + ENTRY.size * i, *e)
    for i, f in enumerate(files):
        f[1] = at_names + file_names[i]
        FILE.pack_into(out, at_files + FILE.size * i, *f)
    for i, (n, s) in enumerate(needs.items()):
        bits = sum(1 << k for k in s)
        NEED.pack_into(out, at_needs + NEED.size * i, at_names + need_names[i], *(bits >> 32 * k & 0xFFFFFFFF for k in range(8)))
    out[at_names:at_names + len(names)] = names
    HEAD.pack_into(out, 0, MAGIC, NEW, len(entries), len(out), h[4], len(files), at_files, at_pieces)
    start_size = sum(table[k][1] for k in needs[''])
    PIECES.pack_into(out, at_pieces, len(pieces), 0, at_entries, needs_n, at_needs, start_size, 0, 0)
    for k, (start, size) in enumerate(table):       # the first one's, without this table
        PIECE.pack_into(out, at_pieces + PIECES.size + PIECE.size * k, start, size,
                        zlib.crc32(memoryview(out)[start if k else at_entries:start + size]))
    struct.pack_into('<I', out, at_pieces + 4, zlib.crc32(memoryview(out)[:at_entries]))
    check(d, out)
    return bytes(out), pieces, needs, table, game


def check(old, new):
    """the same things with the same bytes in both, or nothing is written"""
    def read(d):
        h = HEAD.unpack_from(d)
        at = HEAD.size if h[1] == OLD else PIECES.unpack_from(d, h[7])[2]
        name = lambda o: bytes(d[o:d.index(b'\0', o)])
        for i in range(h[2]):
            e = ENTRY.unpack_from(d, at + ENTRY.size * i)
            yield name(e[1]), e[0], bytes(d[e[2]:e[2] + e[3]]), bytes(d[e[4]:e[4] + 768]) if e[4] else b'', e[5:]
        for i in range(h[5]):
            f = FILE.unpack_from(d, h[6] + FILE.size * i)
            yield name(f[1]), f[0], bytes(d[f[4]:f[4] + f[3]]) if f[4] else b'', b'', f[2:4]
    for a, b in zip(read(old), read(new)):
        if a != b:
            raise SystemExit(f'{a[0]!r} came out wrong: nothing written')


def main(argv):
    loud = '-v' in argv
    argv = [a for a in argv if a != '-v']
    if len(argv) not in (2, 3) or argv[0].startswith('-'):
        raise SystemExit(__doc__)
    pak = Pack(argv[0])
    with open(argv[1], 'rb') as f:
        d = f.read()
    if pak.size != HEAD.unpack_from(d)[4]:
        raise SystemExit('the image was not made from this pack')
    out, pieces, needs, table, game = cut(pak, d)
    new = argv[-1] + '.new'         # the one there stays until this is whole
    try:
        with open(new, 'wb') as f:
            f.write(out)
        os.replace(new, argv[-1])
    finally:
        if os.path.exists(new):
            os.remove(new)
    mb = lambda s: sum(table[k][1] for k in s) / 1048576
    if loud:
        for n, s in needs.items():
            print(f'{mb(s):6.2f} MB {n or "to start"}: {" ".join(map(str, sorted(s)))}')
    levels = [n for n in needs if n and n[0] != '@']
    print(f'{len(pieces)} pieces: {mb(needs[""]):.1f} MB to start, {len(needs) - 1 - len(levels)} characters, {len(levels)} levels, image {len(out)} bytes')


if __name__ == '__main__':
    main(sys.argv[1:])
