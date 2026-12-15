#!/usr/bin/env python3
"""Has any port changed its extractor since the copy in games/ was made?

  tools/check_upstream.py            (run from a checkout; needs git and network)

For each game, clones its port (with its submodules) at its current default branch,
runs tools/vendor.py on it into a temporary copy of this repository, and compares the
result with games/<id>/: the extractor's files, and the manifest without the commit ids
(a port gets commits that do not touch its extractor). Prints what differs; exit code 1
if anything does, 0 if all are the same. The monthly workflow opens an issue on 1.
"""
import filecmp
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COMMIT_KEYS = ("port_commit", "core_commit")


def run(*cmd, cwd=None):
    subprocess.check_call(cmd, cwd=cwd, stdout=subprocess.DEVNULL)


def same_tree(a, b):
    c = filecmp.dircmp(a, b)
    diffs = [os.path.join(os.path.relpath(a, ROOT), n) for n in c.left_only + c.right_only + c.diff_files + c.funny_files]
    for d in c.common_dirs:
        diffs += same_tree(os.path.join(a, d), os.path.join(b, d))
    return diffs


def main():
    tmp = tempfile.mkdtemp()
    changed = []
    try:
        copy = os.path.join(tmp, "repo")
        shutil.copytree(ROOT, copy, ignore=shutil.ignore_patterns(".git", "pyodide", "__pycache__"))
        for gid in json.load(open(os.path.join(ROOT, "games", "index.json"))):
            old = json.load(open(os.path.join(ROOT, "games", gid, "game.json")))
            # (a BIOS, Mega-CD's: no extractor; the list of known BIOS is the core's own,
            # tools/megacd_bios.py: has it changed?)
            if old.get("kind") == "bios":
                core = os.path.join(tmp, gid)
                run("git", "clone", "-q", "--filter=blob:none", "-b", old["bios"]["core_branch"], old["port"], core)
                r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "megacd_bios.py"), core,
                                    "--ref", "HEAD", "--check"], capture_output=True, text=True)
                if r.returncode:
                    changed.append(gid)
                    print(f"## {old['name']} ({gid})")
                    print(r.stdout.strip() + f" {old['port']}/tree/{old['bios']['core_branch']}\n")
                else:
                    print(r.stdout.strip())
                continue
            # (gmrunner: its converter comes from a release's tools zip, tools/gmr_vendor.py)
            if "release" in old:
                tags = subprocess.check_output(["git", "ls-remote", "--tags", old["port"]], text=True)
                vers = sorted({t.rsplit("/", 1)[1] for t in tags.split() if t.startswith("refs/tags/v")
                               and not t.endswith("^{}")}, key=lambda v: [int(x) if x.isdigit() else 0
                                                                          for x in v[1:].split(".")])
                if vers and vers[-1] != old["release"]:
                    changed.append(gid)
                    print(f"## {old['name']} ({gid})")
                    print(f"New release {vers[-1]} (here {old['release']}): `tools/gmr_vendor.py {vers[-1]}`, "
                          f"test with `tools/gmr.py` and the page.\n")
                else:
                    print(f"{gid}: same release as games/{gid}/ ({old['release']})")
                continue
            port = os.path.join(tmp, gid)
            run("git", "clone", "-q", "--depth", "1", old["port"], port)
            run("git", "submodule", "update", "-q", "--init", "--depth", "1", cwd=port)
            # (Doom: whd_gen's sources are compared by their SHA-256, without rebuilding the wasm)
            subprocess.check_call([sys.executable, os.path.join(copy, "tools", "vendor.py"), gid, port],
                                  stdout=subprocess.DEVNULL, env={**os.environ, "VENDOR_NO_WASM": "1"})
            new = json.load(open(os.path.join(copy, "games", gid, "game.json")))
            files = [f for f in same_tree(os.path.join(ROOT, "games", gid), os.path.join(copy, "games", gid))
                     if not f.endswith("game.json")]
            meta = [k for k in set(old) | set(new) if k not in COMMIT_KEYS and old.get(k) != new.get(k)]
            # a port that takes a tool from another project's default branch at build time
            # (Tomb Raider: OpenLara's packer from master): has that branch moved on?
            if "packer_script_sha256" in old:
                head = subprocess.check_output(["git", "ls-remote", old["core_repo"], "HEAD"], text=True).split()[0]
                if head != old["core_commit"]:
                    meta.append(f"core_commit (the port builds {old['core_repo']} at master, now {head[:10]}; "
                                f"pinned here: {old['core_commit'][:10]})")
            if files or meta:
                changed.append(gid)
                print(f"## {old['name']} ({gid})")
                print(f"Port now at {new['port']}/commit/{new['port_commit']}, extractor from "
                      f"{new['core_repo'].removesuffix('.git')}/commit/{new['core_commit']}.")
                for f in files:
                    print(f"- file changed: `{f}`")
                for k in meta:
                    print(f"- manifest field changed: `{k}`")
                print()
            else:
                print(f"{gid}: same extractor as games/{gid}/")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if changed:
        print("To update: `tools/vendor.py <id> <port checkout>`, test with `tools/run_local.py`, commit games/.")
    sys.exit(1 if changed else 0)


if __name__ == "__main__":
    main()
