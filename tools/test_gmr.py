#!/usr/bin/env python3
"""The GameMaker card, end to end: the page in a headless Chromium against gmr_prep.py here.

  tools/test_gmr.py [GAME ...] [--keep-temp]

GAME: a game as a user would choose it (a .zip / .apk / .exe, a data.win, or a folder: dropped
on the page, subfolders too); without one, tools/gmr_fixture.py makes synthetic games: a plain
one, and one with sounds in files of their own, as a .zip and as a folder. Each is run through the page (served from this
folder; Playwright's Chromium) and through games/gmr/tools/gmr_prep.py with this machine's
Python (numpy, Pillow, soundfile), and the two packs are compared chunk by chunk, with the
.keys files. Chunks made from decoded sound (SNDA) or quantized images (IMG8) may differ by
rounding: libsndfile, numpy and Pillow are other builds in the browser. Everything else must
be identical.

Needs: pip install playwright numpy pillow soundfile, and playwright's Chromium.
"""
import argparse
import atexit
import functools
import http.server
import io
import json
import os
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def chunks(b):
    out, o = {}, 8
    while o < len(b):
        tag, size = b[o:o + 4].decode("latin1"), struct.unpack_from("<I", b, o + 4)[0]
        out[tag] = b[o + 8:o + 8 + size]
        o += 8 + size
    return out


def snda(b):
    """SNDA's entries: (codec, channels, rate, frames, data)"""
    n = struct.unpack_from("<I", b, 0)[0]
    out = []
    for o in struct.unpack_from(f"<{n}I", b, 4):
        codec, ch, rate, frames, size = struct.unpack_from("<HHIII", b, o)
        out.append((codec, ch, rate, frames, b[o + 16:o + 16 + size]))
    return out


def check_snda(mine, ref):
    """the same sounds, in the same codecs; every Ogg the page made decodes, as long as the
    one made here -> number of problems"""
    import soundfile
    bad = 0
    a, b = snda(mine), snda(ref)
    if len(a) != len(b):
        print(f"    {len(a)} sounds vs {len(b)}")
        return 1
    for k, (x, y) in enumerate(zip(a, b)):
        if x[:4] != y[:4]:
            print(f"    sound {k}: codec/channels/rate/frames {x[:4]} vs {y[:4]}")
            bad += 1
        elif x[0] == 2 and x[4] != y[4]:
            fx, fy = soundfile.info(io.BytesIO(x[4])), soundfile.info(io.BytesIO(y[4]))
            if (fx.frames, fx.samplerate, fx.channels) != (fy.frames, fy.samplerate, fy.channels):
                print(f"    sound {k}: Ogg of {fx.frames} frames at {fx.samplerate} vs {fy.frames} at {fy.samplerate}")
                bad += 1
    ogg = sum(1 for x in a if x[0] == 2)
    print(f"    {len(a)} sounds, same codecs and lengths{f'; {ogg} Ogg, all decoding' if ogg else ''}" if not bad else "")
    return bad


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{s.server_address[1]}/"


# A folder dropped on the page: Playwright cannot drag one, so its files come in by an <input> for
# folders and are handed to the page's own drop as the browser would, entry by entry.
DROP = """(input) => {
  const root = {name: '', kids: new Map()};
  for (const f of input.files) {
    let at = root; const p = f.webkitRelativePath.split('/');
    p.forEach((n, i) => { if (!at.kids.has(n)) at.kids.set(n, i < p.length - 1 ? {name: n, kids: new Map()} : {name: n, file: f}); at = at.kids.get(n); });
  }
  const entry = (n, dir) => { const fullPath = dir + '/' + n.name; return n.file
    ? {name: n.name, fullPath, isDirectory: false, file: (ok) => ok(new File([n.file], n.name))}
    : {name: n.name, fullPath, isDirectory: true, createReader: () => { let all = [...n.kids.values()].map((k) => entry(k, fullPath)); return {readEntries: (ok) => { const some = all; all = []; ok(some); }}; }}; };
  const e = new Event('drop', {bubbles: true, cancelable: true});
  e.dataTransfer = {items: [...root.kids.values()].map((k) => ({kind: 'file', webkitGetAsEntry: () => entry(k, ''), getAsFile: () => null}))};
  document.getElementById('drop').dispatchEvent(e);
}"""


def page_run(url, game, out_dir):
    """-> (the .zip, what the page says of the sounds it did not find)"""
    from playwright.sync_api import sync_playwright
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(accept_downloads=True)
        pg.goto(url)
        if os.path.isdir(game):
            pg.evaluate("() => { const i = document.createElement('input'); i.type = 'file'; i.id = 'aFolder'; i.webkitdirectory = true; document.body.append(i); }")
            pg.set_input_files("#aFolder", game)
            pg.locator("#aFolder").evaluate(DROP)
        else:
            pg.set_input_files("#file", game)
        pg.wait_for_selector("#picked:not([hidden]), #unknown:not([hidden])", timeout=60000)
        if pg.is_visible("#unknown"):
            raise SystemExit(f"page: {pg.inner_text('#unknown')}")
        print("  page:", pg.inner_text("#romLabel"), "|", pg.inner_text("#romFile"))
        t0 = time.time()
        pg.click("#goBtn")
        pg.wait_for_selector("#done:not([hidden]), #failed:not([hidden])", timeout=900000)
        if pg.is_visible("#failed"):
            raise SystemExit(f"page: {pg.inner_text('#failed')}\n{pg.inner_text('#log')[-3000:]}")
        with pg.expect_download() as d:
            pg.click("#dlLink")
        path = os.path.join(out_dir, d.value.suggested_filename)
        d.value.save_as(path)
        print(f"  page: {time.time() - t0:.0f} s;", pg.inner_text("#log").strip().split("\n")[-1])
        note = pg.inner_text("#doneNote") if pg.is_visible("#doneNote") else ""
        if note:
            print("  page:", note)
        b.close()
    return path, note


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("games", nargs="*")
    ap.add_argument("--keep-temp", action="store_true")
    a = ap.parse_args()
    os.makedirs(os.path.join(ROOT, "build"), exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="gmr-test-", dir=os.path.join(ROOT, "build"))
    if not a.keep_temp:
        atexit.register(shutil.rmtree, tmp, True)
    games = a.games
    if not games:
        games = [os.path.join(tmp, "Fixture Game.zip"), os.path.join(tmp, "Loose Game.zip"), os.path.join(tmp, "Loose Game")]
        for g, more in zip(games, ([], ["--loose"])):
            subprocess.check_call([sys.executable, os.path.join(ROOT, "tools", "gmr_fixture.py"), g, *more], stdout=subprocess.DEVNULL)
        with zipfile.ZipFile(games[1]) as z:
            z.extractall(tmp)
    url = serve()
    bad = 0
    for game in games:
        print(game)
        nat = os.path.join(tmp, "native")
        shutil.rmtree(nat, ignore_errors=True)
        # (the port's scripts alone: beside them in games/gmr/tools is the page's soundfile.py)
        tools = os.path.join(tmp, "tools")
        os.makedirs(tools, exist_ok=True)
        for f in os.listdir(os.path.join(ROOT, "games", "gmr", "tools")):
            if f.endswith(".py") and f != "soundfile.py":
                shutil.copy2(os.path.join(ROOT, "games", "gmr", "tools", f), tools)
        # (a loose data file alone, as the page gets it: gmr_prep.py would take what is beside it too)
        src = game
        if os.path.isfile(game) and not game.lower().endswith((".zip", ".apk", ".exe", ".7z")):
            src = os.path.join(tmp, "alone", os.path.basename(game))
            os.makedirs(os.path.dirname(src), exist_ok=True)
            shutil.copy2(game, src)
        said = json.loads(subprocess.check_output([sys.executable, os.path.join(tools, "gmr_prep.py"), src, "--out-dir", nat, "--json"],
                                                  stderr=subprocess.DEVNULL, env={**os.environ, "TMPDIR": tmp}))
        path, note = page_run(url, game, tmp)
        z = zipfile.ZipFile(path)
        # (the sounds in files of their own: as many found, and the page names the ones that were not)
        gone = said["sounds_missing"]
        print(f"  sounds in other files: from {said['sound_files']}, missing: {', '.join(gone) or 'none'}")
        if bool(note) != bool(gone) or any(x not in note for x in gone):
            print("  the page does not say which sounds are missing")
            bad += 1
        if not a.games and "Loose" in game and (said["sound_files"], gone) != (3, ["mus_gone.ogg"]):
            print("  NOT the sounds the synthetic game has")
            bad += 1
        names = sorted(z.namelist())
        print("  zip:", ", ".join(names))
        for n in names:
            mine = z.read(n)
            # (by kind: a game's loose files are named for the folder here, for the game there)
            ref = open(next(os.path.join(nat, f) for f in os.listdir(nat) if f.endswith(os.path.splitext(n)[1])), "rb").read()
            if n.endswith(".keys"):
                # (the comment at the top names the pack)
                body = lambda b: [x for x in b.decode().split("\n") if not x.startswith("# gmrunner:")]
                ok = body(mine) == body(ref)
                print(f"  {os.path.basename(n)}: {'identical' if ok else 'DIFFERENT'}")
                bad += not ok
                continue
            cm, cr = chunks(mine), chunks(ref)
            for tag in cr:
                same = cm.get(tag) == cr[tag]
                note = "identical" if same else f"differs ({len(cm.get(tag, b''))} vs {len(cr[tag])} bytes)"
                if not same and tag in ("SNDA", "IMG8") and tag in cm:
                    x, y = cm[tag], cr[tag]
                    n = sum(p != q for p, q in zip(x, y)) + abs(len(x) - len(y))
                    note += f", {n} bytes ({100 * n / max(len(y), 1):.2f}%)"
                if tag == "SNDA" and not same and tag in cm:
                    print(f"  {tag}: {note}")
                    bad += check_snda(cm[tag], cr[tag])
                    continue
                if not same and tag not in ("SNDA", "IMG8"):
                    bad += 1
                    note += "  <-- must be identical"
                print(f"  {tag}: {note}")
            if list(cm) != list(cr):
                print("  chunk order differs:", list(cm), list(cr))
                bad += 1
    print("FAILED" if bad else "ok")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
