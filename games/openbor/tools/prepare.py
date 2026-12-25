#!/usr/bin/env python3
"""Prepare an OpenBOR game for the console in one go.

usage: prepare.py <game.pak> [--name NAME] [--out DIR] [--slim] [--lazy]
                  [--tables] [--drop PREFIX]... [--force]

Leaves in DIR (default: card), ready to be copied to the root of the SD card:

    roms/openbor/NAME.pak      the game: names normalised, Ogg music converted
    roms/openbor/NAME.gnw      its image, in the pieces the console copies as they are needed
    covers/openbor/NAME.img    its cover for the launcher (needs Pillow)

NAME is what the launcher's list shows; the pack's own name unless given.
--slim leaves out what nothing in the game names, --drop what you choose
(both as in pakslim.py). --lazy is for a game that runs out of memory: its
data/models.txt has the engine read most characters at the start ("load"), and
with it each one but the playable ones is read when it first appears ("know").
--tables is for one still short of memory: the tables for shadows and
transparencies (64 KB each) go in the image instead of being made in RAM.
A game the console cannot run (16/32-bit colour, a screen bigger than 320x240,
scripts for a newer OpenBOR) is refused unless --force. The original pack is not changed.

Runs the other tools, from this folder or from a build of the repository."""
import os, re, shutil, struct, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
MODES = ('320x240', '480x272', '640x480', '720x480', '800x480', '800x600', '960x540')


# script functions that OpenBOR got after the version the console has (docs/engine-base.md)
LATER = set("""array get set size getgfxproperty changedrawmethod drawspriteq clearspriteq getlayerproperty
    changelayerproperty loadscript compilescript executescript allocscript finditem pickup waypoints strwidth options
    shutdown closefilestream adjustwalkanimation settexture setvertex trianglelist""".split())


def tool(name):
    for d in (HERE, os.path.join(HERE, '..', 'build', 'run', 'pc')):
        for n in (name, name + '.wasm'):                # (.wasm: in a browser, in Game Prep)
            if os.path.isfile(os.path.join(d, n)):
                return os.path.join(d, n)
    raise SystemExit(f'{name} is not here: unzip the whole tools folder, or build it (make -f port/pc/Makefile mkimage pakmusic)')


def run(what, *cmd):
    """a tool's last line, or its last words if it fails"""
    print(what + '...', flush=True)
    p = subprocess.run([str(c) for c in cmd], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    out = p.stdout.decode('utf-8', 'replace').strip().splitlines() or ['']
    if p.returncode:
        raise SystemExit('\n'.join(out[-8:]) + f'\n{what}: failed')
    return out[-1]


def entries(pak):
    """name -> (offset, size) of a pack"""
    with open(pak, 'rb') as f:
        if f.read(4) != b'PACK':
            raise SystemExit(f'{pak} is not an OpenBOR pack' + (': .spk packs are encrypted, the engine cannot read them' if pak.lower().endswith('.spk') else ''))
        end = f.seek(-4, 2)
        f.seek(struct.unpack('<I', f.read(4))[0])
        t = f.read(end - f.tell())
    r, p = {}, 0
    while p + 12 <= len(t):
        ln, start, size = struct.unpack_from('<III', t, p)
        if ln == 0:
            break
        r[t[p + 12:p + ln].split(b'\0')[0].decode('latin-1').lower().replace('\\', '/')] = (start, size)
        p += ln
    return r


def unfit(pak, files):
    """why the console cannot run it, by its data/video.txt"""
    if 'data/video.txt' not in files:
        return None                                     # the engine's default: 320x240, 8 bits
    start, size = files['data/video.txt']
    with open(pak, 'rb') as f:
        f.seek(start)
        text = f.read(size).decode('latin-1')
    for line in text.splitlines():
        w = line.split('#')[0].split()
        if w and w[0].lower() == 'colourdepth' and [x.lower() for x in w[1:2]] != ['8bit']:
            return f'{w[1] if len(w) > 1 else "32bit"} colour'
        if len(w) > 1 and w[0].lower() == 'video' and w[1] != '0':
            return 'a ' + (MODES[int(w[1])] if w[1].isdigit() and int(w[1]) < len(MODES) else w[1]) + ' screen'
    return None


def later(pak, files):
    """the functions its scripts call that the console's OpenBOR does not have"""
    if HERE not in sys.path:
        sys.path.insert(0, HERE)
    import pakslim
    called, own = set(), set()
    with open(pak, 'rb') as f:
        def read(name):
            f.seek(files[name][0])
            return f.read(files[name][1])
        for n in pakslim.reached({n: lambda n=n: read(n) for n in files}):
            if n.endswith('.txt'):
                text = ' '.join(re.findall(r'(?is)@script\b(.*?)@end_script', read(n).decode('latin-1')))
            elif n.endswith(('.c', '.h')):
                text = read(n).decode('latin-1')
            else:
                continue
            text = re.sub(r'(?s)/\*.*?\*/|//[^\n]*|"[^"\n]*"', ' ', text)
            own.update(re.findall(r'\b(?:void|int|float|char)\s+(\w+)\s*\(', text))
            called.update(re.findall(r'\b([A-Za-z_]\w*)\s*\(', text))
    return sorted(c for c in called - own if c in LATER or c.startswith('aicheck'))


def lazy(pak):
    """In place: data/models.txt, "load" -> "know" but for the playable characters;
    the levels, without their "load" lines (the engine loads what appears)"""
    files = entries(pak)
    if 'data/models.txt' not in files:
        return 'no data/models.txt'
    with open(pak, 'r+b') as f:
        def read(name):
            if name not in files:
                return b''
            f.seek(files[name][0])
            return f.read(files[name][1])

        late = set()

        def change(m):
            path = m.group(4).decode('latin-1').lower().replace('\\', '/')
            if re.search(rb'(?im)^[ \t]*type[ \t]+player\b', read(path)):
                return m.group(0)
            late.add(m.group(3).split()[0].lower())
            return m.group(1) + (b'know' if m.group(2).lower() == b'load' else m.group(2)) + m.group(3) + m.group(4)
        text = read('data/models.txt')
        new = re.sub(rb'(?im)^([ \t]*)(load|know)([ \t]+\S+[ \t]+)(\S+)', change, text)
        assert len(new) == len(text)
        f.seek(files['data/models.txt'][0])
        f.write(new)
        levels = 0
        for m in re.finditer(rb'(?im)^[ \t]*file[ \t]+(\S+)', read('data/levels.txt')):
            path = m.group(1).decode('latin-1').lower().replace('\\', '/')
            old = read(path)
            cut = re.sub(rb'(?im)^([ \t]*)load([ \t]+)(\S+)',
                         lambda m: m.group(1) + b'#oad' + m.group(2) + m.group(3)
                         if m.group(3).lower() in late else m.group(0), old)
            if cut != old:
                assert len(cut) == len(old)
                f.seek(files[path][0])
                f.write(cut)
                levels += 1
    return f'{sum(a != b for a, b in zip(text.splitlines(), new.splitlines()))} characters read when they appear, {levels} levels without loads'


def main(argv):
    src, name, out, slim, force, late, tables, i = None, None, 'card', [], False, False, [], 0
    while i < len(argv):
        a = argv[i]
        if a in ('--name', '--out', '--drop'):
            if i + 1 == len(argv):
                raise SystemExit(__doc__)
            if a == '--name': name = argv[i + 1]
            elif a == '--out': out = argv[i + 1]
            else: slim += [a, argv[i + 1]]
            i += 1
        elif a == '--slim': slim.append('--unused')
        elif a == '--force': force = True
        elif a == '--lazy': late = True
        elif a == '--tables': tables = ['-t']
        elif a.startswith('-') or src: raise SystemExit(__doc__)
        else: src = a
        i += 1
    if not src:
        raise SystemExit(__doc__)
    name = name or os.path.splitext(os.path.basename(src))[0]
    if len(name) > 60 or name != name.strip(' .') or any(c in '\\/:*?"<>|' or c < ' ' for c in name):
        raise SystemExit(f'"{name}" cannot be a file name on the card: give another with --name')
    files = entries(src)
    why = unfit(src, files)
    if why:
        print(f'{name} uses {why}: the console only has memory for 320x240 in 8-bit colour.')
        if not force:
            raise SystemExit('Not prepared (--force to do it anyway).')
    new = later(src, files)
    if new:
        print(f'{name} needs a newer OpenBOR than the one the console has: its scripts use {", ".join(new)}.')
        if not force:
            raise SystemExit('Not prepared (--force to do it anyway).')
    roms, covers = (os.path.join(out, d, 'openbor') for d in ('roms', 'covers'))
    os.makedirs(roms, exist_ok=True)
    pak, gnw, img = os.path.join(roms, name + '.pak'), os.path.join(roms, name + '.gnw'), os.path.join(covers, name + '.img')
    if os.path.exists(pak) and os.path.samefile(src, pak):
        raise SystemExit(f'{pak} is the original pack: choose another folder with --out')
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        now, new = os.path.join(tmp, 'a.pak'), os.path.join(tmp, 'b.pak')
        run('Normalising the names', sys.executable, tool('paknorm.py'), src, now)
        if slim:
            print('  ' + run('Leaving out what is not needed', sys.executable, tool('pakslim.py'), now, new, *slim).split(' -> ')[0])
            os.replace(new, now)
        if late:
            print('  ' + lazy(now))
        if any(n.endswith('.ogg') for n in entries(now)):
            print('  ' + run('Converting the Ogg music (it may take a minute)', tool('openbor_pakmusic'), now, new).rsplit(' -> ', 1)[0])
            os.replace(new, now)
        print('  ' + run('Making the image', tool('openbor_mkimage'), now, os.path.join(tmp, 'a.gnw'), *tables))
        print('  ' + run('Cutting it in pieces', sys.executable, tool('pakchunks.py'), now, os.path.join(tmp, 'a.gnw')))
        shutil.move(now, pak)
        shutil.move(os.path.join(tmp, 'a.gnw'), gnw)
    made = [pak, gnw]
    try:
        import PIL                                      # noqa: F401 (pakcover.py needs it)
        os.makedirs(covers, exist_ok=True)
        run('Making the cover', sys.executable, tool('pakcover.py'), pak, img)
        made.append(img)
    except ImportError:
        print('No cover: it needs Pillow (python3 -m pip install pillow).')
    except SystemExit as e:
        print(f'No cover: {e}')
    print(f'\nReady. Copy what is in "{out}" to the root of the SD card:')
    for f in made:
        print(f'  {os.path.relpath(f, out)}  {os.path.getsize(f) / 1e6:.1f} MB' if not f.endswith('.img') else f'  {os.path.relpath(f, out)}')


if __name__ == '__main__':
    main(sys.argv[1:])
