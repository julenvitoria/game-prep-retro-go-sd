#!/usr/bin/env python3
"""Has any port changed its extractor since the copy in games/ was made?

  tools/check_upstream.py            (run from a checkout; needs git and network)

For each game, clones its port (with its submodules) at its current default branch,
runs tools/vendor.py on it into a temporary copy of this repository, and compares the
result with games/<id>/: the extractor's files, and the manifest without the commit ids
(a port gets commits that do not touch its extractor). Prints what differs. A game that
cannot be checked (a clone that failed, say) does not stop the others. Exit code: 0 if all are
the same, 1 if any changed, 2 if any could not be checked, 3 if both. The monthly workflow opens
an issue on 1 and 3, and fails on 2 and 3.
"""
import filecmp
import json
import os
import shutil
import subprocess
import sys
import tempfile
import traceback

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COMMIT_KEYS = ("port_commit", "core_commit")


def run(*cmd, cwd=None, env=None):
    r = subprocess.run(cmd, cwd=cwd, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    sys.stderr.write(r.stderr)
    r.check_returncode()


def same_tree(a, b):
    c = filecmp.dircmp(a, b)
    diffs = [os.path.join(os.path.relpath(a, ROOT), n) for n in c.left_only + c.right_only + c.diff_files + c.funny_files]
    for d in c.common_dirs:
        diffs += same_tree(os.path.join(a, d), os.path.join(b, d))
    return diffs


def why(e):
    """what went wrong, in one line: the command's own last words if it left any"""
    if isinstance(e, subprocess.CalledProcessError):
        said = (e.stderr or "").strip().split("\n")[-1]
        return said or f"`{e.cmd[0]}` ended with {e.returncode}"
    return f"{type(e).__name__}: {e}"


def check(gid, old, tmp, copy):
    """compares one game with its port, printing what differs -> True if anything does"""
    port = os.path.join(tmp, gid)
    run("git", "clone", "-q", "--depth", "1", old["port"], port)
    run("git", "submodule", "update", "-q", "--init", "--depth", "1", cwd=port)
    # (Doom: whd_gen's sources are compared by their SHA-256, without rebuilding the wasm)
    run(sys.executable, os.path.join(copy, "tools", "vendor.py"), gid, port,
        env={**os.environ, "VENDOR_NO_WASM": "1"})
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
    return bool(files or meta)


def main():
    # (in build/, never the system's /tmp; left out of the repo's copy below)
    os.makedirs(os.path.join(ROOT, "build"), exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="check-", dir=os.path.join(ROOT, "build"))
    changed, broken = [], []
    try:
        copy = os.path.join(tmp, "repo")
        shutil.copytree(ROOT, copy, ignore=shutil.ignore_patterns(".git", "pyodide", "__pycache__", "build"))
        for gid in json.load(open(os.path.join(ROOT, "games", "index.json"))):
            old = json.load(open(os.path.join(ROOT, "games", gid, "game.json")))
            if old.get("kind") == "processor":
                # (EarthBound: its own workflow rebuilds it from each new release of the port)
                print(f"{gid}: kept current by .github/workflows/{gid}.yml")
                continue
            try:
                if check(gid, old, tmp, copy):
                    changed.append(gid)
            except Exception as e:
                # (the other games are still checked)
                traceback.print_exc()
                broken.append(gid)
                print(f"{gid}: NOT CHECKED: {why(e)}")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if changed:
        print("To update: `tools/vendor.py <id> <port checkout>`, test with `tools/run_local.py`, commit games/.")
    if broken:
        print(f"Not checked, because of an error: {', '.join(broken)}. The workflow's log has the details.")
    sys.exit((1 if changed else 0) + (2 if broken else 0))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        # (Python's own exit code for this is 1, which here means "changed")
        traceback.print_exc()
        sys.exit(2)
