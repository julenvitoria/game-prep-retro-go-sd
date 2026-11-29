#!/usr/bin/env python3
"""A port's C tool (Wolf3D's wf_render, VVVVVV's vv_render, Tyrian's ty_render) for the
browser, as wasm32-wasi.

  tools/c_tool/build.py <port checkout> <out.wasm> '<spec as JSON>'

spec: {"groups": [{"flags": [...], "sources": [...]}, ...], "link": [...], "cxx": bool}: each group's
sources compiled with its flags (paths from the port's root), as the port's own
tools/build_renderers.sh does, then linked together. Built by clang 18 with the WASI sysroot of
wasi-sdk 22, fetched from its GitHub release into build/wasi if not there (as for whd_gen);
compat/ comes first on the include path (setjmp.h for a tool that never jumps).
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
W = os.path.join(ROOT, "build", "wasi")
REL = "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-22"


def toolchain():
    if not os.path.isdir(os.path.join(W, "wasi-sysroot")):
        os.makedirs(W, exist_ok=True)
        for t in ("wasi-sysroot-22.0.tar.gz", "libclang_rt.builtins-wasm32-wasi-22.0.tar.gz"):
            subprocess.check_call(f"curl -fsSL {REL}/{t} | tar xz -C {W}", shell=True)
    rd = os.path.join(W, "rd")             # clang's own headers + the wasm32 builtins
    if not os.path.isdir(os.path.join(rd, "include")):
        res = subprocess.check_output(["clang", "-print-resource-dir"], text=True).strip()
        shutil.copytree(os.path.join(res, "include"), os.path.join(rd, "include"))
    if not os.path.isdir(os.path.join(rd, "lib", "wasi")):
        shutil.copytree(os.path.join(W, "lib", "wasi"), os.path.join(rd, "lib", "wasi"))
    return ["--target=wasm32-wasi", f"--sysroot={W}/wasi-sysroot", "-resource-dir", rd,
            "-I" + os.path.join(HERE, "compat")]


def main():
    port, out, spec = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]), json.loads(sys.argv[3])
    t = toolchain()
    with tempfile.TemporaryDirectory() as tmp:
        objs = []
        for g in spec["groups"]:
            for src in g["sources"]:
                o = os.path.join(tmp, f"{len(objs)}.o")
                subprocess.check_call(["clang"] + t + g["flags"] + ["-c", src, "-o", o], cwd=port)
                objs.append(o)
        # (a C++ tool links with clang++, for libc++)
        subprocess.check_call(["clang++" if spec.get("cxx") else "clang"] + t + ["-O2"] + objs + ["-lm"] + spec.get("link", [])
                              + ["-Wl,-z,stack-size=8388608", "-o", out], cwd=port)
    os.chmod(out, 0o644)
    print(f"{out}: {os.path.getsize(out)} bytes")


if __name__ == "__main__":
    main()
