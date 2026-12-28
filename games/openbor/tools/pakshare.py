#!/usr/bin/env python3
"""Write a copy of an OpenBOR .PAK whose characters share their scripts.

usage: pakshare.py <in.pak> <out.pak> [--part BYTES]

Every character compiles a copy of its own of its "animationscript", even when
twenty of them name the same file, and all of it although it uses three of its
functions. In the copy, the functions the characters of a file reach go to one
file that the engine loads once ("#import"), and what each character has in its
@cmd and @script lines goes to files of up to BYTES (1200), shared as well when
two characters have the same. A "keyscript" and the like used by two or more
characters is shared whole.

What the game does is the same. Whatever this does not understand for sure
stays as it was, and it says so: code outside a function, a macro, a variable
that a function reads before giving it a value (it would see another
character's).

It needs a core with imports that work: 0.1.11 or later."""
import re, struct, sys

HOME = 'data/scripts/gnw/'
TYPE = r'(?:void|int|float|char)'
TOKEN = re.compile(r'"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'|/\*.*?\*/|//[^\n]*|[ \t\r]+|\n\s*', re.S)
WHOLE = ('script', 'thinkscript', 'takedamagescript', 'onfallscript', 'onpainscript', 'onblocksscript', 'onblockwscript',
         'onblockoscript', 'onblockzscript', 'onblockascript', 'onmovexscript', 'onmovezscript', 'onmoveascript',
         'ondeathscript', 'onkillscript', 'didblockscript', 'ondoattackscript', 'didhitscript', 'onspawnscript', 'keyscript')
SMALL = 600                                             # bytes: under this a file is not worth sharing whole


class Unsure(Exception):
    """something this tool does not understand for sure"""


def path(name):
    return name.lower().replace('\\', '/')


def bare(text):
    """without comments nor spare blanks; what is between quotes, as it is"""
    def one(m):
        t = m.group(0)
        return t if t[0] in '"\'' else '\n' if t[0] == '\n' else ' '
    return TOKEN.sub(one, text)


def masked(text):
    """as long as the text, with what is between quotes blank"""
    return re.sub(r'"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'', lambda m: ' ' * len(m.group(0)), text)


def functions(text):
    """name -> its text, of a script that has nothing but functions"""
    text = bare(text)
    m, out, at = masked(text), {}, 0
    if '#' in m:
        raise Unsure('has a # directive')
    while m[at:].strip():
        h = re.compile(r'\s*' + TYPE + r'\s+(\w+)\s*\(([^(){};]*)\)\s*\{').match(m, at)
        if not h:
            raise Unsure('has code outside a function: ' + ' '.join(text[at:].split())[:40])
        k, i = 1, h.end()
        while k and i < len(m):
            k += {'{': 1, '}': -1}.get(m[i], 0)
            i += 1
        if k:
            raise Unsure(f'{h.group(1)}() does not end')
        if h.group(1) in out:
            raise Unsure(f'has two {h.group(1)}()')
        out[h.group(1)] = text[at:i].strip()
        at = i
    return out


def calls(text):
    return re.findall(r'\b([A-Za-z_]\w*)\s*\(', masked(text))


def stale(text):
    """a variable the function may read before giving it a value, or None"""
    m = masked(text)
    m = m[m.index('{'):]
    for d in re.finditer(r'\b' + TYPE + r'\s+([^;(){}]+);', m):
        for v in d.group(1).split(','):
            if '=' in v or not v.strip():
                continue
            n = re.compile(r'\b' + re.escape(v.strip()) + r'\b').search(m, d.end())
            if n and not re.match(r'\s*=[^=]', m[n.end():]):
                return v.strip()
    return None


class Pack:
    def __init__(self, name):
        d = open(name, 'rb').read()
        if d[:4] != b'PACK':
            raise SystemExit(f'{name} is not an OpenBOR pack')
        self.names, self.data, p = [], {}, struct.unpack('<I', d[-4:])[0]
        while p + 12 <= len(d) - 4:
            ln, start, size = struct.unpack_from('<III', d, p)
            if not ln:
                break
            n = d[p + 12:p + ln].split(b'\0')[0].decode('latin-1')
            self.names.append(n)
            self.data[path(n)] = d[start:start + size]
            p += ln

    def text(self, name):
        return self.data[path(name)].decode('latin-1')

    def add(self, name, text):
        self.names.append(name)
        self.data[name] = text.encode('latin-1')

    def write(self, name):
        table, at = bytearray(), 8
        with open(name, 'wb') as f:
            f.write(b'PACK\0\0\0\0')
            for n in self.names:
                d, nb = self.data[path(n)], n.encode('latin-1') + b'\0'
                table += struct.pack('<III', 12 + len(nb), at, len(d)) + nb
                at += len(d)
                f.write(d)
            f.write(bytes(table) + struct.pack('<I', at))


def script(pack, name, seen=None):
    """a script's text with what it includes in its place, each file once"""
    seen = set() if seen is None else seen
    if path(name) in seen:
        return ''
    if path(name) not in pack.data:
        raise Unsure(f'{name} is not in the pack')
    seen.add(path(name))
    return re.sub(r'(?m)^[ \t]*#[ \t]*include[ \t]+"([^"\n]+)"[ \t]*$',
                  lambda m: '\n' + script(pack, m.group(1), seen) + '\n', bare(pack.text(name)))


def own(text, prefix):
    """a character's text -> (the text with one call for all the @cmd and @script of each
    animation, the functions it calls). As load_cached_model() does it: an @cmd is a call in
    the frame it is in, its words, cut at blanks, the arguments; an @script, what it holds"""
    out, made, now, first, frame = [], {}, [], None, 0

    def close():
        nonlocal now, first
        if now:
            body, last = '', None
            for f, x in now:
                if f != last and last is not None:
                    body += '}\n'
                if f != last and f is not None:
                    body += f'if(frame=={f}){{\n'
                body, last = body + x + '\n', f
            body += '}\n' if last is not None else ''
            out[first] = f'@script {made.setdefault(body, prefix + str(len(made)))}(frame,animnum); @end_script'
        now, first = [], None
    lines, i = text.replace('\r', '').split('\n'), 0
    while i < len(lines):
        line = lines[i]
        i += 1
        w = line.split('#')[0].split()
        c = w[0].lower() if w else ''
        if c == 'anim':
            close()
            frame = 0
        if c == 'frame':
            frame += 1
        if c == '@cmd':
            w = w[:18]
            if len(w) < 2:
                raise Unsure('has an @cmd with nothing')
            now.append((frame, f'{w[1]}({", ".join(w[2:])});'))
        elif c == '@script':
            x = line.split('@script', 1)[1]
            while '@end_script' not in x:
                if i == len(lines):
                    raise Unsure('has an @script that does not end')
                x += '\n' + lines[i]
                i += 1
            x = bare(x.split('@end_script')[0]).strip()
            if '#' in masked(x):
                raise Unsure('has a # in an @script')
            if masked(x).count('{') != masked(x).count('}'):
                raise Unsure('has an @script with a brace too many')
            now.append((None, x))
        elif c.startswith('@'):
            raise Unsure(f'has a {c}')
        else:
            out.append(line)
            continue
        if first is None:
            first = len(out)
            out.append('')
    close()
    return '\n'.join(out), {n: f'void {n}(int frame, int animnum){{\n{b}}}' for b, n in made.items()}


def reach(want, have):
    """the functions of `have` that `want` calls, directly or not"""
    todo, seen = [x for x in want if x in have], set()
    while todo:
        x = todo.pop()
        if x not in seen:
            seen.add(x)
            todo += [y for y in calls(have[x]) if y in have]
    return seen


def main(argv):
    part = 1200
    if '--part' in argv:
        i = argv.index('--part')
        part, argv = int(argv[i + 1]), argv[:i] + argv[i + 2:]
    if len(argv) != 2 or argv[0].startswith('-'):
        raise SystemExit(__doc__)
    pack = Pack(argv[0])
    if 'data/models.txt' not in pack.data:
        raise SystemExit('no data/models.txt')
    if any(n.startswith(HOME) for n in pack.data):
        raise SystemExit('its characters share their scripts already')
    models, notes = [], {}
    for m in re.finditer(r'(?im)^[ \t]*(?:load|know)[ \t]+(\S+)[ \t]+(\S+)', pack.text('data/models.txt')):
        if path(m.group(2)) in pack.data and path(m.group(2)) not in models:
            models.append(path(m.group(2)))
    line = {k: re.compile(r'(?im)^([ \t]*%s[ \t]+)(\S+)' % k) for k in WHOLE + ('animationscript',)}
    files, shared, used = {}, {}, {}                    # text -> its name; a script -> its name; its functions in use

    def named(text, kind):
        return files.setdefault(text, f'{HOME}{kind}{len(files)}.c')

    # 1. the animation scripts
    todo = []
    for model in models:
        text = pack.text(model)
        found = line['animationscript'].findall(text)
        if not found:
            continue
        name = path(found[0][1])
        try:
            if len(found) > 1:
                raise Unsure('has two animationscript')
            have = functions(script(pack, name))
            if 'main' in have:
                raise Unsure(f'{name} has a main()')
            prefix = 'gnw'
            while any(prefix in t for t in (text, *have.values())):
                prefix += '_'
            text, mine = own(text, prefix)
            want = reach([c for t in mine.values() for c in calls(t)], have)
            for f in sorted(want):
                v = stale(have[f])
                if v:
                    raise Unsure(f'{f}() in {name} reads {v} before giving it a value')
            for t in mine.values():
                v = stale(t)
                if v:
                    raise Unsure(f'an @script reads {v} before giving it a value')
        except Unsure as e:
            notes.setdefault(str(e), []).append(model)
            continue
        shared.setdefault(name, f'{HOME}s{len(shared)}.c')
        used.setdefault(name, (have, set()))[1].update(want)
        todo.append((model, name, text, mine, bool(want)))
    for model, name, text, mine, any_ in todo:
        head = f'#import "{shared[name]}"\n' if any_ else ''
        all_, now = head, ''
        for f in [*mine.values(), None]:
            if now and (f is None or len(now) + len(f) > part):
                all_ += f'#import "{named(head + now, "p")}"\n'
                now = ''
            now += f'{f}\n' if f else ''
        pack.data[model] = line['animationscript'].sub(lambda m: m.group(1) + named(all_ or '\n', 'm'), text).encode('latin-1')
    for name, (have, want) in used.items():
        if want:
            pack.add(shared[name], '\n'.join(t for f, t in have.items() if f in want) + '\n')

    # 2. the scripts that are a file with its main(), the ones two or more characters name
    users = {}
    for model in models:
        for k in WHOLE:
            for _, name in line[k].findall(pack.text(model)):
                users.setdefault(path(name), set()).add(model)
    whole = 0
    for name, who in users.items():
        try:
            if len(who) < 2 or path(name) not in pack.data or len(script(pack, name)) < SMALL:
                continue
            have = functions(script(pack, name))
            if 'main' not in have:
                raise Unsure(f'{name} has no main()')
            if any('gnwmain' in t or 'main' in calls(t[t.index('{'):]) for t in have.values()):
                raise Unsure(f'{name} calls its main()')
            if re.match(TYPE + r'\s+main\s*\(\s*(?:void)?\s*\)', have['main']) is None:
                raise Unsure(f'{name}: main() has arguments')
            have['main'] = re.sub(r'\bmain\b', 'gnwmain', have['main'], count=1)
            want = reach(['gnwmain'], {**have, 'gnwmain': have['main']}) - {'gnwmain'} | {'main'}
            for f in sorted(want):
                v = stale(have[f])
                if v:
                    raise Unsure(f'{f}() in {name} reads {v} before giving it a value')
        except Unsure as e:
            notes.setdefault(str(e), []).extend(sorted(who))
            continue
        to = f'{HOME}w{whole}.c'
        whole += 1
        pack.add(to, '\n'.join(t for f, t in have.items() if f in want) + '\n')
        call = named(f'#import "{to}"\nvoid main(){{\ngnwmain();\n}}\n', 'm')
        for model in who:
            text = pack.text(model)
            for k in WHOLE:
                text = line[k].sub(lambda m: m.group(1) + (call if path(m.group(2)) == name else m.group(2)), text)
            pack.data[model] = text.encode('latin-1')
    for text, name in files.items():
        pack.add(name, text)
    pack.write(argv[1])
    for why, who in notes.items():
        print(f'left as it was, {len(who)} ({", ".join(w.split("/")[-1] for w in who[:3])}{"..." if len(who) > 3 else ""}): {why}')
    print(f'{len(todo)} characters share {len(used)} animation scripts, {whole} other scripts shared -> {argv[1]}')


if __name__ == '__main__':
    main(sys.argv[1:])
