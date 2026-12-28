#!/usr/bin/env python3
"""The OpenBOR card, end to end: the page in a headless Firefox against the port's prepare.py here.

  tools/test_openbor.py PORT [PACK[|MODE] ...]

PORT: an openbor-retro-go-sd checkout with its PC tools built (make -f port/pc/Makefile all).
Without PACKs, a tiny game made here (no game's data is in this repository), loose and in a .zip,
and what the page must refuse: 16-bit colour, a big screen, an .spk, scripts for a newer
OpenBOR. With PACKs, each goes to the page and to prepare.py with the same options (MODE: full,
slim, lazy, tables or share; without it, the one the page starts with). The .pak and the .gnw of the two
must be the same bytes, but for the songs that came from Ogg (the same length, header and sound: the
last bit of a sample may differ); the cover, the same picture but for its JPEG (Pyodide's Pillow
writes it with other bytes).

Needs Firefox and geckodriver (its WebDriver is spoken to directly) and Pillow.
"""
import functools
import http.server
import io
import json
import os
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import zipfile
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_POST(self):                      # (the page's result, saved: a download without a folder to look in)
            n, path = int(self.headers["Content-Length"]), self.server.saved
            with open(path, "wb") as f:
                while n:
                    b = self.rfile.read(min(n, 1 << 20))
                    n -= len(b)
                    f.write(b)
            self.send_response(204)
            self.end_headers()
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s


class Firefox:
    """the few WebDriver calls this needs"""

    def __init__(self, tmp):
        self.session = self.proc = None
        self.url = os.environ.get("GWX_WEBDRIVER")          # (one that is already running)
        if not self.url:
            with socket.socket() as s:
                s.bind(("127.0.0.1", 0))
                port = s.getsockname()[1]
            self.url = f"http://127.0.0.1:{port}"
            self.proc = subprocess.Popen(["geckodriver", "--port", str(port), "--profile-root", tmp], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                self.call("GET", "/status")
                break
            except OSError:
                time.sleep(0.2)
        self.session = self.call("POST", "/session", {"capabilities": {"alwaysMatch": {
            "browserName": "firefox", "moz:firefoxOptions": {"args": ["-headless"]}, "timeouts": {"script": 900000}}}})["sessionId"]

    def call(self, method, path, body=None):
        if self.session:
            path = f"/session/{self.session}{path}"
        r = urllib.request.Request(self.url + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                   headers={"Content-Type": "application/json"})
        try:
            return json.load(urllib.request.urlopen(r, timeout=1000))["value"]
        except urllib.error.HTTPError as e:
            raise RuntimeError(json.load(e)["value"]["message"]) from None

    def js(self, code, *args):
        return self.call("POST", "/execute/sync", {"script": code, "args": list(args)})

    def wait_js(self, code, *args):
        """code calls done(value)"""
        return self.call("POST", "/execute/async", {"script": "const done = arguments[arguments.length - 1];" + code, "args": list(args)})

    def files(self, css, paths):
        e = list(self.call("POST", "/element", {"using": "css selector", "value": css}).values())[0]
        self.call("POST", f"/element/{e}/value", {"text": "\n".join(paths)})

    def quit(self):
        try:
            self.call("DELETE", "")
        finally:
            if self.proc:
                try:
                    self.proc.terminate()
                    self.proc.wait()
                except PermissionError:     # (a snap's: not ours to stop)
                    print(f"geckodriver goes on at {self.url}: GWX_WEBDRIVER={self.url} uses it again")


def pack(path, files):
    out, table = bytearray(b"PACK\0\0\0\0"), bytearray()
    for name, data in files.items():
        n = name.replace("/", "\\").upper().encode() + b"\0"        # (as old packs have them)
        table += struct.pack("<III", 12 + len(n), len(out), len(data)) + n
        out += data
    out += table + struct.pack("<I", len(out))
    open(path, "wb").write(out)
    return path


def tiny(d, name, **more):
    """a game with nothing but what the tools look at"""
    from PIL import Image, ImageDraw

    def gif(w, h, k):
        im = Image.new("P", (w, h))
        im.putpalette([(i * k) % 256 for i in range(768)])
        ImageDraw.Draw(im).ellipse((2, 2, w - 3, h - 3), fill=10 * k)
        b = io.BytesIO()
        im.save(b, "GIF")
        return b.getvalue()
    files = {
        "data/levels.txt": b"set one\nfile data/levels/one.txt\n",
        "data/models.txt": b"load Hero data/chars/hero/hero.txt\nload Thug data/chars/thug/thug.txt\n",
        "data/levels/one.txt": b"music data/music/one.bor\nbackground data/bgs/one/bg.gif\nspawn Thug\ncoords 100 200\nat 0\n",
        "data/chars/hero/hero.txt": b"name Hero\ntype player\nanim idle\ndelay 5\nframe data/chars/hero/idle.gif\n",
        "data/chars/thug/thug.txt": b"name Thug\ntype enemy\nanim idle\ndelay 5\nframe data/chars/thug/idle.gif\n",
        "data/chars/hero/idle.gif": gif(60, 90, 3), "data/chars/thug/idle.gif": gif(50, 80, 5),
        "data/chars/nobody/idle.gif": gif(40, 40, 7),
        "data/bgs/title.gif": gif(320, 240, 9), "data/bgs/one/bg.gif": gif(640, 160, 11), "data/bgs/unused/bg.gif": gif(320, 160, 13),
        "data/music/one.bor": bytes(range(256)) * 40,
    }
    files.update({k.replace("__", "/").replace("_txt", ".txt").replace("_c", ".c"): v for k, v in more.items()})
    return pack(os.path.join(d, name), files)


def choose(ff, url, path):
    """the page, afresh, with that file -> (its error, or None; the option it starts with)"""
    ff.call("POST", "/url", {"url": url})
    ff.wait_js("const f = () => document.querySelectorAll('#games tr').length ? done(1) : setTimeout(f, 50); f();")
    ff.files("#file", [path])
    err = ff.wait_js("const f = () => { const u = document.getElementById('unknown'), p = document.getElementById('picked');"
                     "if (!u.hidden) done(u.textContent); else if (!p.hidden) done(null); else setTimeout(f, 50); }; f();")
    return err, None if err else ff.js("const s = document.querySelector('#optBox select'); return s && s.value;")


def make(ff, server, mode, out):
    """the button, and the .zip it gives, in out -> (the .zip's name, seconds), or the page's error"""
    if mode:
        ff.js("const s = document.querySelector('#optBox select'); s.value = arguments[0]; s.dispatchEvent(new Event('change'));", mode)
    t = time.time()
    ff.js("document.getElementById('goBtn').click();")
    err = ff.wait_js("const f = () => { const d = document.getElementById('done'), e = document.getElementById('failed');"
                     "if (!e.hidden) done(e.textContent + '\\n' + document.getElementById('log').textContent); else if (!d.hidden) done(null); else setTimeout(f, 200); }; f();")
    if err:
        return err
    took = time.time() - t
    server.saved = out
    ff.wait_js("const a = document.getElementById('dlLink'); fetch(a.href).then((r) => r.blob()).then((b) => fetch('/saved', { method: 'POST', body: b })).then(() => done(1));")
    return ff.js("return document.getElementById('dlLink').download;"), took


def same_picture(page, here, port, pak):
    """both JPEGs against the picture they are of, as pakcover.py makes it: the page's must be as
    close to it as the one made here"""
    from PIL import Image
    sys.path.insert(0, os.path.join(port, "tools"))
    import pakcover
    im = Image.open(io.BytesIO(pakcover.find(pak, "data/bgs/title.gif"))).convert("RGB").resize((128, 96), Image.LANCZOS).tobytes()

    def off(data):
        x = Image.open(io.BytesIO(data)).convert("RGB").tobytes()
        return sum(abs(p - q) for p, q in zip(x, im)) / len(im) if len(x) == len(im) else 1e9
    return off(page) <= off(here) * 1.2 + 0.5


def adpcm(data):
    """The samples of a mono .bor song (OpenBOR's source/adpcmlib)"""
    last, k, out = 0, 0, []
    steps = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97,
             107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724,
             796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026,
             4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500,
             20350, 22385, 24623, 27086, 29794, 32767]
    for byte in data:
        for n in (byte >> 4, byte & 15):
            step = steps[k]
            d = (step >> 3) + (step if n & 4 else 0) + (step >> 1 if n & 2 else 0) + (step >> 2 if n & 1 else 0)
            last = max(-32768, last - d) if n & 8 else min(32767, last + d)
            k = min(88, max(0, k + (-1, -1, -1, -1, 2, 4, 6, 8)[n & 7]))
            out.append(last)
    return out


def same_sound(a, b):
    """Two versions of a song: is what they differ in 25 dB below it? (a short one can differ in many
    bytes and little sound: each of the format's steps starts from the one before)"""
    x, y = adpcm(a), adpcm(b)
    return sum((i - j) ** 2 for i, j in zip(x, y)) * 316 < sum(i * i for i in x)


def songs(a, b):
    """Two packs that differ: how many songs do, if that is all, and each in its length and its header
    the same, and in 95% of its bytes or its sound (an Ogg does not decode to the same last bit on two
    machines); None if they are not the same game"""
    n = struct.unpack("<I", a[-4:])[0]
    if len(a) != len(b) or a[n:] != b[n:]:
        return None
    other = 0
    while n + 12 <= len(a) - 4:
        entry, start, size = struct.unpack_from("<III", a, n)
        if not entry:
            break
        n += entry
        x, y = a[start:start + size], b[start:start + size]
        if x != y:
            if x[:160] != y[:160] or x[:9] != b"BOR music":
                return None
            if sum(i != j for i, j in zip(x, y)) > size * 0.05 and not same_sound(x[160:], y[160:]):
                return None
            other += 1
    return other


def compare(ff, server, url, port, path, mode, tmp, seen):
    name, mine = os.path.basename(path), os.path.join(seen, os.path.basename(path))
    if mine != path:
        shutil.copy(path, mine)
    try:
        err, first = choose(ff, url, mine)
        r = err or make(ff, server, mode, os.path.join(tmp, "page.zip"))
        ff.call("POST", "/url", {"url": "about:blank"})      # (its files let go)
    finally:
        if mine != path:
            os.remove(mine)
    if err:
        return f"{name}: refused: {err}"
    if isinstance(r, str):
        return f"{name}: not made: {r}"
    mode = mode or first
    manifest = json.load(open(os.path.join(ROOT, "games", "openbor", "game.json")))
    args = next(c["args"] for c in manifest["options"][0]["choices"] if c["id"] == mode)
    out = os.path.join(tmp, "here")
    shutil.rmtree(out, ignore_errors=True)
    with zipfile.ZipFile(os.path.join(tmp, "page.zip")) as z:
        if z.testzip():
            return f"{name}: damaged .zip"
        stem = next(n for n in z.namelist() if n.endswith(".gnw")).split("/")[-1][:-4]
        if path.endswith(".zip"):
            with zipfile.ZipFile(path) as src:
                path = src.extract(next(n for n in src.namelist() if n.endswith(".pak")), tmp)
        subprocess.check_call([sys.executable, os.path.join(port, "tools", "prepare.py"), path, "--name", stem, "--out", out, *args], stdout=subprocess.DEVNULL)
        want = sorted(os.path.relpath(os.path.join(b, f), out) for b, _, fs in os.walk(out) for f in fs)
        if sorted(z.namelist()) != want:
            return f"{name}: the page made {z.namelist()}, prepare.py {want}"
        for n in want:
            here = open(os.path.join(out, n), "rb")
            if n.endswith(".img"):
                if not same_picture(z.read(n), here.read(), port, path):
                    return f"{name}: {n} is another picture"
                continue
            with z.open(n) as page:
                while True:
                    a, b = page.read(1 << 20), here.read(1 << 20)
                    if a != b:
                        there = songs(z.read(n), open(os.path.join(out, n), "rb").read()) if n.endswith(".pak") else None
                        if not there:
                            return f"{name}: {n} is not the same"
                        print(f"    {name}: {there} songs from Ogg not the same to the last bit")
                        break
                    if not a:
                        break
    size = os.path.getsize(os.path.join(tmp, "page.zip")) / 1e6
    shutil.rmtree(out)
    os.remove(os.path.join(tmp, "page.zip"))
    print(f"ok  {name} ({stem}, {mode}): the same {len(want)} files, {size:.0f} MB, {r[1]:.0f} s", flush=True)
    return None


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    port, packs = os.path.abspath(sys.argv[1]), sys.argv[2:]
    os.makedirs(os.path.join(ROOT, "build"), exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="openbor-test-", dir=os.path.join(ROOT, "build"))
    # what Firefox opens (a snap's only sees the home folder's files: GWX_TMP names a folder there)
    seen = tempfile.mkdtemp(prefix="openbor-test-", dir=os.environ["GWX_TMP"]) if os.environ.get("GWX_TMP") else tmp
    server, bad, ff = serve(), [], None
    url = f"http://127.0.0.1:{server.server_address[1]}/"
    try:
        ff = Firefox(seen)
        if packs:
            for p in packs:
                path, _, mode = p.partition("|")
                bad.append(compare(ff, server, url, port, os.path.abspath(path), mode, tmp, seen))
        else:
            game = tiny(seen, "Tiny game.pak")
            zipped = os.path.join(seen, "a download.zip")
            with zipfile.ZipFile(zipped, "w", zipfile.ZIP_DEFLATED) as z:
                z.write(tiny(seen, "zipped.pak"), "folder/zipped.pak")
            for path, mode in ((game, ""), (game, "full"), (game, "tables"), (game, "share"), (zipped, "slim")):
                bad.append(compare(ff, server, url, port, path, mode, tmp, seen))
            spk = os.path.join(seen, "locked.spk")
            open(spk, "wb").write(os.urandom(5000))
            for path, says in ((tiny(seen, "colour.pak", data__video_txt=b"colourdepth 16bit\n"), "16bit"),
                               (tiny(seen, "screen.pak", data__video_txt=b"video 2\n"), "640x480"), (spk, ".spk")):
                err, _ = choose(ff, url, path)
                ok = err and says in err
                print(f"{'ok ' if ok else 'BAD'} {os.path.basename(path)}: {err}", flush=True)
                bad.append(None if ok else f"{path}: not refused as it should")
            newer = tiny(seen, "newer.pak", data__scripts__update_c=b"void main()\n{\n drawspriteq();\n}\n")
            err, _ = choose(ff, url, newer)
            r = err or make(ff, server, "", os.path.join(tmp, "page.zip"))
            ok = isinstance(r, str) and "drawspriteq" in r.split("\n")[0]
            print(f"{'ok ' if ok else 'BAD'} newer.pak: {r if not ok else r.splitlines()[0]}", flush=True)
            bad.append(None if ok else "newer.pak: not refused as it should")
    finally:
        if ff:
            ff.quit()
        for d in {tmp, seen}:
            shutil.rmtree(d, ignore_errors=True)
    bad = [b for b in bad if b]
    print("\n".join(["", *bad]) if bad else "all the same")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
