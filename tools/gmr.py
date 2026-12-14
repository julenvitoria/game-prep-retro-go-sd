#!/usr/bin/env python3
"""Prepare a GameMaker Studio 1.x game for gmrunner (gmr.bin), with gmrunner's own converter.

  tools/gmr.py SOURCE [--out-dir DIR] [--name NAME] [--force] [--replace-keys]

SOURCE is the game as it was downloaded: a .zip, .apk, .7z, a self-extracting .exe, a folder,
or the data.win itself. This does no conversion of its own: it runs gmrunner's gmr_prep.py
(games/gmr/tools/, copied from one gmrunner release by tools/gmr_vendor.py) with this
machine's Python, as

  python3 -I games/gmr/tools/gmr_prep.py SOURCE --out-dir DIR --json

and shows what it says. The script runs nothing from the game: it extracts the game's folder
to a temporary folder beside the output and removes it. It writes NAME.gmr and NAME.keys
(the console's buttons) in DIR (default out/gmr/ here); an existing pack is an error unless
--force, and an existing .keys (maybe the player's own) is never replaced unless
--replace-keys. Big music takes minutes: Maldita Castilla's 67 minutes are re-encoded.

Needs numpy, Pillow and soundfile with libsndfile 1.1 or later with Vorbis (PyPI's wheels have
it): pip install -r games/gmr/tools/requirements.txt (py7zr only for a .7z).

On the card:  /cores/gmr.bin (same gmrunner release), /roms/gmr/NAME.gmr, /roms/gmr/NAME.keys

Exit status: 0 the pack is ready; 1 gmr_prep failed (its error is shown); 3 a pack was made but
with a warning that means it is not right (Ogg music left as it was, over the size limit);
2 bad usage or a missing tool or module.

The game's data and the pack are the player's own copy, for personal use: Maldita Castilla is
CC BY-NC-ND 4.0. Never put them in a repository or share them.
"""
import argparse
import atexit
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GAME = os.path.join(ROOT, "games", "gmr")
CHECK = r"""
import json, sys
r = {"missing": []}
for m in ("numpy", "PIL"):
    try:
        __import__(m)
    except Exception:
        r["missing"].append(m)
try:
    import soundfile as sf
    r["libsndfile"] = sf.__libsndfile_version__
    r["vorbis"] = "OGG" in sf.available_formats() and "VORBIS" in sf.available_subtypes("OGG")
except Exception as e:
    r["missing"].append("soundfile")
try:
    import py7zr  # noqa: F401
    r["py7zr"] = True
except Exception:
    r["py7zr"] = False
print(json.dumps(r))
"""
# warnings of gmr_prep.py that mean the pack is not what the console should get
BAD = ("soundfile module is missing", "over --max-mb")


def verify(m):
    """the converter is the release's, file by file"""
    tools = os.path.join(GAME, "tools")
    for f, h in m["tools_sha256"].items():
        p = os.path.join(tools, f)
        if not os.path.isfile(p):
            return f"games/gmr/tools/{f} is missing (tools/gmr_vendor.py {m['release']})"
        if hashlib.sha256(open(p, "rb").read()).hexdigest() != h:
            return f"games/gmr/tools/{f} is not {m['release']}'s (tools/gmr_vendor.py {m['release']})"
    return None


def check_modules(py, need_7z):
    r = json.loads(subprocess.run([py, "-I", "-c", CHECK], capture_output=True, text=True,
                                  check=True).stdout)
    problems, notes = [], []
    if r["missing"]:
        problems.append("missing Python modules: " + ", ".join(r["missing"]))
    if "libsndfile" in r:
        v = tuple(int(x) for x in r["libsndfile"].split(".")[:2] if x.isdigit())
        if v < (1, 1) or not r.get("vorbis"):
            problems.append(f"soundfile's libsndfile {r['libsndfile']} cannot write Ogg Vorbis "
                            f"(needs 1.1 or later with Vorbis)")
    if need_7z and not r["py7zr"]:
        problems.append("a .7z needs the py7zr module")
    return problems, r


def run(cmd, env):
    """gmr_prep.py's report (stderr) as it comes, a line while it says nothing (the music
    takes minutes), its JSON (stdout) at the end"""
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env)
    t0 = time.time()
    last = [t0]

    def pump():
        for line in p.stderr:
            last[0] = time.time()
            print("  " + line.rstrip(), flush=True)

    th = threading.Thread(target=pump, daemon=True)
    th.start()
    out = []
    to = threading.Thread(target=lambda: out.append(p.stdout.read()), daemon=True)
    to.start()
    while p.poll() is None:
        time.sleep(1)
        if time.time() - last[0] >= 30:
            m, s = divmod(int(time.time() - t0), 60)
            print(f"  ... still working ({m}:{s:02d}): re-encoding music takes several minutes",
                  flush=True)
            last[0] = time.time()
    th.join()
    to.join()
    return p.returncode, "".join(out), time.time() - t0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source", help="zip / apk / 7z / exe / folder / data.win")
    ap.add_argument("--out-dir", default=os.path.join(ROOT, "out", "gmr"),
                    help="where NAME.gmr and NAME.keys go (default out/gmr/)")
    ap.add_argument("--name", help="the pack's name (default: from the source)")
    ap.add_argument("--force", action="store_true", help="overwrite an existing pack")
    ap.add_argument("--replace-keys", action="store_true",
                    help="replace an existing NAME.keys (kept by default: it may be the player's)")
    ap.add_argument("--python", default=sys.executable,
                    help="the Python that runs gmr_prep.py (default: this one)")
    a = ap.parse_args()

    m = json.load(open(os.path.join(GAME, "game.json")))
    err = verify(m)
    if err:
        print(f"gmr: {err}", file=sys.stderr)
        return 2
    src = os.path.abspath(a.source)
    out_dir = os.path.abspath(a.out_dir)
    problems, mods = check_modules(a.python, src.lower().endswith(".7z"))
    if problems:
        for pr in problems:
            print(f"gmr: {pr}", file=sys.stderr)
        print(f"gmr: pip install -r {os.path.join(GAME, 'tools', 'requirements.txt')}", file=sys.stderr)
        return 2

    # gmr_prep.py's own temporary folder goes beside the output; its other temporary files
    # (the music being encoded) to one under build/ here, never /tmp
    os.makedirs(os.path.join(ROOT, "build"), exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="gmr-tmp-", dir=os.path.join(ROOT, "build"))
    atexit.register(shutil.rmtree, tmp, True)
    env = dict(os.environ, TMPDIR=tmp, TEMP=tmp, TMP=tmp)

    cmd = [a.python, "-I", os.path.join(GAME, "tools", "gmr_prep.py"), src,
           "--out-dir", out_dir, "--json"]
    if a.name:
        cmd += ["--name", a.name]
    if a.force:
        cmd.append("--force")
    if a.replace_keys:
        cmd.append("--replace-keys")
    print(f"gmrunner {m['release']} gmr_prep.py, libsndfile {mods.get('libsndfile')}: {src}")
    try:
        code, stdout, secs = run(cmd, env)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    try:
        r = json.loads(stdout.strip().splitlines()[-1])
    except (ValueError, IndexError):
        print(f"gmr: gmr_prep.py ended with status {code} and no result", file=sys.stderr)
        return 1 if code == 1 else 2

    if not r.get("ok"):
        print(f"\nFAILED: {r.get('error')}")
        return 1
    bad = [w for w in r.get("warnings", []) if any(b in w for b in BAD)]
    print()
    print(f"{r['name']}.gmr: {r['bytes'] / 1e6:.1f} MB, bytecode {r['bytecode']}, "
          f"music {r['music']} ({r['music_seconds'] / 60:.0f} min), {secs / 60:.1f} min")
    if r.get("keys_file"):
        how = "written" if r.get("keys_written") else "kept as it was (--replace-keys for a new one)"
        print(f"{os.path.basename(r['keys_file'])}: {how}")
    if r.get("buttons"):
        print("buttons: " + ", ".join(f"{b}={k}" for b, k in r["buttons"].items()
                                      if b not in ("UP", "DOWN", "LEFT", "RIGHT")))
    for w in r.get("warnings", []):
        print(f"warning: {w}")
    print(f"\nfiles: {r['out']}" + (f"\n       {r['keys_file']}" if r.get("keys_file") else ""))
    if bad:
        print("\nNOT READY: the warnings above mean the pack is not what the console should get "
              "(soundfile with Vorbis missing?). Fix that and run again with --force.")
        return 3
    print(f"on the card:  {m['also'][0]} (gmrunner {m['release']})")
    print(f"              /roms/gmr/{r['name']}.gmr")
    if r.get("keys_file"):
        print(f"              /roms/gmr/{r['name']}.keys")
    return 0


if __name__ == "__main__":
    sys.exit(main())
