#!/usr/bin/env python3
"""The Mega-CD BIOS list of games/megacd/game.json, from the core itself.

    tools/megacd_bios.py CORE_DIR [--ref origin/megacd] [--check]

CORE_DIR: a checkout of megacd-retro-go-sd (fetched: REF must be there). Reads
the core's table of known BIOS (bios_crcs[] in src/main_megacd.c, CRC32) at REF
and writes it to games/megacd/game.json with REF's commit, so the page takes
what the core takes. --check only says whether the list differs (exit code 1),
for tools/check_upstream.py.

The core's rules, which the page follows (app.js, biosOf()): a 128 KB file
with "SEGA" at 0x100 is a BIOS; a known one is in the list; any other is taken
with a warning. The BIOS tested with the core (bios.tested) are written by hand.
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MANIFEST = os.path.join(ROOT, "games", "megacd", "game.json")


def core_list(core, ref):
    src = subprocess.run(["git", "show", f"{ref}:src/main_megacd.c"], cwd=core, check=True,
                         capture_output=True, text=True).stdout
    m = re.search(r"bios_crcs\[\]\s*=\s*\{([^}]*)\}", src)
    if not m:
        sys.exit("bios_crcs[] not found in the core's src/main_megacd.c")
    crcs = sorted({int(x, 16) for x in re.findall(r"0x([0-9a-fA-F]{8})", m.group(1))})
    commit = subprocess.run(["git", "rev-parse", ref + "^{commit}"], cwd=core, check=True,
                            capture_output=True, text=True).stdout.strip()
    return ["%08x" % c for c in crcs], commit


def main():
    args = sys.argv[1:]
    check = "--check" in args
    ref = "origin/megacd"
    if "--ref" in args:
        ref = args[args.index("--ref") + 1]
        del args[args.index("--ref"):args.index("--ref") + 2]
    args = [a for a in args if a != "--check"]
    if len(args) != 1:
        sys.exit(__doc__)
    crcs, commit = core_list(os.path.abspath(args[0]), ref)
    m = json.load(open(MANIFEST))
    if check:
        same = m["bios"]["crc32"] == crcs
        print("megacd: same BIOS list as the core" if same else
              f"megacd: the core's BIOS list changed ({len(m['bios']['crc32'])} -> {len(crcs)}): tools/megacd_bios.py")
        sys.exit(0 if same else 1)
    m["bios"]["crc32"] = crcs
    m["port_commit"] = m["core_commit"] = commit
    with open(MANIFEST, "w") as f:
        json.dump(m, f, indent=2)
        f.write("\n")
    print(f"games/megacd/game.json: {len(crcs)} BIOS, from {commit[:10]}")


if __name__ == "__main__":
    main()
