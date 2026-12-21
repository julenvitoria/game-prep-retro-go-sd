#!/usr/bin/env python3
"""The TIC-80 card, end to end: the page in a headless Chromium against tic_prep.py here.

  tools/test_tic.py PORT [CART ...] [--keep-temp]

PORT: a tic80-retro-go-sd checkout. Without CARTs, its tests/carts (Lua, Fennel, MoonScript
projects) and, made from them: a plain .tic, a .png cart (its "caRt" chunk), a cart with a
screen (so a cover), a .zip of three, and one whose code does not compile. They go to the
page in one go and to games/tic80/tools/tic_prep.py with this machine's Python and lupa
(pip install lupa pillow); every file the two make (roms/tic80/*.tic, covers/tic80/*.img)
must be identical (a cover as close to its picture as the one made here: it is a JPEG,
which Pyodide's Pillow writes with other bytes), and the cart that does not compile must be named on the page as not made.

Needs: pip install playwright lupa pillow, and playwright's Chromium.
"""
import argparse
import atexit
import functools
import http.server
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import zipfile
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{s.server_address[1]}/"


def fixtures(port, d, tools):
    """the carts to try, in d"""
    carts = sorted(os.path.join(port, "tests", "carts", f) for f in os.listdir(os.path.join(port, "tests", "carts"))
                   if f.endswith((".lua", ".fnl", ".moon")))
    out = list(carts)
    # a plain .tic (as TIC-80 saves one) and a .png cart holding it
    plain = os.path.join(d, "plain")
    subprocess.check_call([sys.executable, os.path.join(tools, "tic_prep.py"), carts[-1], "--text",
                           "--out-dir", plain, "--no-covers"], stdout=subprocess.DEVNULL)
    tic = os.path.join(d, "plaincart.tic")
    shutil.copy(os.path.join(plain, os.listdir(plain)[0]), tic)
    out.append(tic)
    raw = open(tic, "rb").read()
    import struct
    from PIL import Image
    import io
    b = io.BytesIO()
    Image.new("RGB", (16, 16), (40, 80, 120)).save(b, "PNG")
    png = b.getvalue()
    z = zlib.compress(raw)
    chunk = struct.pack(">I", len(z)) + b"caRt" + z + struct.pack(">I", zlib.crc32(b"caRt" + z))
    i = png.index(b"IEND") - 4
    open(os.path.join(d, "pngcart.png"), "wb").write(png[:i] + chunk + png[i:])
    out.append(os.path.join(d, "pngcart.png"))
    # a cart with a screen: its cover
    src = open(carts[-1], "rb").read()
    screen = b"\n-- <SCREEN>\n" + b"".join(b"-- %03d:" % y + "".join(f"{(x // 8 + y // 8) % 16:x}" for x in range(240)).encode() + b"\n"
                                         for y in range(136)) + b"-- </SCREEN>\n"
    open(os.path.join(d, "withscreen.lua"), "wb").write(src + screen)
    out.append(os.path.join(d, "withscreen.lua"))
    # three in a .zip, and one that does not compile
    with zipfile.ZipFile(os.path.join(d, "some carts.zip"), "w") as zf:
        for c in carts[:3]:
            zf.write(c, "carts/zipped_" + os.path.basename(c))
    out.append(os.path.join(d, "some carts.zip"))
    open(os.path.join(d, "broken.lua"), "w").write("-- title: broken\nfunction TIC()\n  x = = 1\nend\n")
    out.append(os.path.join(d, "broken.lua"))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("port")
    ap.add_argument("carts", nargs="*")
    ap.add_argument("--keep-temp", action="store_true")
    a = ap.parse_args()
    os.makedirs(os.path.join(ROOT, "build"), exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="tic-test-", dir=os.path.join(ROOT, "build"))
    if not a.keep_temp:
        atexit.register(shutil.rmtree, tmp, True)
    # the port's tool alone (beside it in games/tic80/tools is the page's lupa.py)
    tools = os.path.join(tmp, "port", "tools")
    shutil.copytree(os.path.join(ROOT, "games", "tic80", "third_party"), os.path.join(tmp, "port", "third_party"))
    os.makedirs(tools)
    shutil.copy2(os.path.join(ROOT, "games", "tic80", "tools", "tic_prep.py"), tools)
    carts = a.carts or fixtures(os.path.abspath(a.port), tmp, tools)
    # here: the zips' carts taken out, as the page does
    here = os.path.join(tmp, "here_in")
    os.makedirs(here)
    flat = []
    for c in carts:
        if c.endswith(".zip"):
            with zipfile.ZipFile(c) as zf:
                for n in zf.namelist():
                    if n.lower().endswith((".tic", ".png", ".lua", ".fnl", ".moon")):
                        p = os.path.join(here, os.path.basename(n))
                        open(p, "wb").write(zf.read(n))
                        flat.append(p)
        else:
            flat.append(c)
    nat = os.path.join(tmp, "native")
    subprocess.run([sys.executable, os.path.join(tools, "tic_prep.py"), *flat, "--out-dir",
                    os.path.join(nat, "roms", "tic80")], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                   env={**os.environ, "TMPDIR": tmp})
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(accept_downloads=True)
        pg.goto(serve())
        pg.set_input_files("#file", carts)
        pg.wait_for_selector("#picked:not([hidden]), #unknown:not([hidden])", timeout=60000)
        if pg.is_visible("#unknown"):
            raise SystemExit("page: " + pg.inner_text("#unknown"))
        print("page:", pg.inner_text("#romLabel"))
        pg.click("#goBtn")
        pg.wait_for_selector("#done:not([hidden]), #failed:not([hidden])", timeout=600000)
        if pg.is_visible("#failed"):
            raise SystemExit("page: " + pg.inner_text("#failed") + "\n" + pg.inner_text("#log")[-2000:])
        note = pg.inner_text("#doneNote") if pg.is_visible("#doneNote") else ""
        with pg.expect_download() as d:
            pg.click("#dlLink")
        got = os.path.join(tmp, d.value.suggested_filename)
        d.value.save_as(got)
        z = zipfile.ZipFile(got)
        print("download:", d.value.suggested_filename)
        b.close()
    bad = 0
    made = sorted(n for n in z.namelist() if not n.endswith("/"))
    ref = sorted(os.path.relpath(os.path.join(r, f), nat) for r, _, fs in os.walk(nat) for f in fs)
    if made != ref:
        print("files differ:\n  page: ", made, "\n  here: ", ref)
        bad += 1
    same = [n for n in made if n in ref and z.read(n) == open(os.path.join(nat, n), "rb").read()]
    print(f"{len(same)} of {len(ref)} files identical")
    # a cover is a JPEG: Pyodide's Pillow (another libjpeg) writes other bytes for the same
    # picture. Each JPEG against the picture before JPEG (tic_prep.py's own steps): the page's
    # must be as close to it as the one made here
    import io
    from PIL import Image
    sys.path.insert(0, tools)
    import tic_prep
    sources = {os.path.splitext(os.path.basename(c))[0]: c for c in flat}
    for n in sorted(set(made) & set(ref) - set(same)):
        if not n.startswith("covers/"):
            print(f"  {n}: DIFFERENT")
            bad += 1
            continue
        chunks, _ = tic_prep.load(sources[os.path.splitext(os.path.basename(n))[0]])
        im = tic_prep.cover_picture(chunks)
        lossless = im.resize((tic_prep.COVER_W, round(im.size[1] * tic_prep.COVER_W / im.size[0])),
                             Image.Resampling.LANCZOS).convert("RGB").tobytes()

        def off(data):
            x = Image.open(io.BytesIO(data)).convert("RGB").tobytes()
            return sum(abs(p - q) for p, q in zip(x, lossless)) / len(lossless) if len(x) == len(lossless) else 1e9
        mine, theirs = off(z.read(n)), off(open(os.path.join(nat, n), "rb").read())
        ok = mine <= theirs * 1.2 + 0.5
        print(f"  {n}: other bytes; off the picture by {mine:.2f} on average, {theirs:.2f} here"
              + ("" if ok else "  <-- too far"))
        bad += not ok
    print("not made, on the page:", note.replace("\n", " | ") or "(nothing)")
    if not a.carts and "broken.lua" not in note:
        bad += 1
    print("FAILED" if bad else "ok")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
