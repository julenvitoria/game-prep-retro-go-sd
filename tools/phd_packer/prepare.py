#!/usr/bin/env python3
"""The OpenLara GBA packer's sources, prepared exactly as the Tomb Raider port does it.

  tools/phd_packer/prepare.py <openlara-retro-go-sd checkout> <openlara commit | checkout> <out dir>

The port's scripts/phd_to_pkd.py downloads the packer from OpenLara's `master` and patches it
for Unix (unix_compat.h, common_unix.h, main_unix.cpp, out_GBA.h fixes, its Makefile). This
imports that very script and runs its fetch_sources() and write_port_files(), only pointed at
one OpenLara commit instead of `master`, and at <out dir> instead of its build folder: the
sources come out as the port would build them on that day. Given an OpenLara checkout (a
folder) instead of a commit, the files are taken from it rather than downloaded.
"""
import importlib.util
import shutil
import subprocess
import sys
from pathlib import Path


def main():
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    port, commit, out = Path(sys.argv[1]).resolve(), sys.argv[2], Path(sys.argv[3]).resolve()
    script = port / "scripts" / "phd_to_pkd.py"
    sys.path.insert(0, str(script.parent))
    spec = importlib.util.spec_from_file_location("phd_to_pkd", script)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    if "/master/" not in mod.UPSTREAM:
        sys.exit(f"the port's UPSTREAM changed ({mod.UPSTREAM}): check it")
    if Path(commit).is_dir():                       # a local OpenLara checkout
        local = Path(commit).resolve()
        commit = subprocess.check_output(["git", "-C", str(local), "rev-parse", "HEAD"], text=True).strip()
        def download(url, dest, *, force=False):
            rel = url.split("/master/", 1)[1]
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(local / rel, dest)
        mod.download = download
    else:
        mod.UPSTREAM = mod.UPSTREAM.replace("/master/", f"/{commit}/")
    mod.PACKER_DIR = out
    out.mkdir(parents=True, exist_ok=True)
    mod.fetch_sources()
    mod.write_port_files()
    print(f"{out}: packer sources of OpenLara {commit[:10]}, patched by {script.name}")


if __name__ == "__main__":
    main()
