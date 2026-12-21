#!/usr/bin/env python3
"""lua.wasm: Lua 5.3.6 for the browser (wasm32-wasi).

  tools/lua/build.py <out.wasm>

TIC-80's cart tool (tic80-retro-go-sd's tools/tic_prep.py) runs Lua through lupa's lua53
module: to compile a cart's Lua into bytecode, and to run Fennel's and MoonScript's
compilers. Pyodide has no lupa, so the page gives the tool a `lupa` module of its own
(tools/lua/lupa.py) that runs this program: Lua 5.3.6, the release lupa bundles, built
unchanged from its tag (github.com/lua/lua), with main.c as its command line.

Sources into build/lua/src (git clone). Built as C++ (Lua's errors are then C++ exceptions,
not setjmp/longjmp, which WASI lacks: MoonScript's compiler raises and catches errors) with
wasi-sdk 33 and WebAssembly exception handling, as Jazz Jackrabbit's tool
(tools/c_tool/build.py, toolchain_eh). os.execute, os.tmpname, io.tmpfile and io.popen are left out
(WASI has no processes): stub.c makes them fail. (Not LUA_USE_C89: its integers are
long, 4 bytes here; lupa's, and the console's, are 8.)
"""
import glob
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "tools", "c_tool"))
import build as c_tool  # noqa: E402

B = os.path.join(ROOT, "build", "lua")
REPO, TAG = "https://github.com/lua/lua", "v5.3.6"


def main():
    out = os.path.abspath(sys.argv[1])
    src = os.path.join(B, "src")
    if not os.path.isdir(src):
        subprocess.check_call(["git", "-c", "advice.detachedHead=false", "clone", "-q", "--depth", "1",
                               "-b", TAG, REPO, src])
    bin_dir, t = c_tool.toolchain_eh()
    cxx = os.path.join(bin_dir, "clang++")
    files = [f for f in sorted(glob.glob(os.path.join(src, "*.c")))
             if os.path.basename(f) not in ("lua.c", "luac.c", "onelua.c", "ltests.c")]
    files += [os.path.join(HERE, "main.c"), os.path.join(HERE, "stub.c")]
    obj = os.path.join(B, "obj")
    os.makedirs(obj, exist_ok=True)
    flags = ["-O2", "-w", "-D_WASI_EMULATED_SIGNAL", "-D_WASI_EMULATED_PROCESS_CLOCKS",
             "-I" + src]
    # (os.execute and os.tmpname: no processes and no temporary names in WASI -- they fail)
    no_os = ["-DL_tmpnam=32"]
    objs = []
    for f in files:
        o = os.path.join(obj, os.path.basename(f)[:-2] + ".o")
        lang = ["-x", "c"] if f.endswith("stub.c") else ["-x", "c++"]
        subprocess.check_call([cxx] + t + lang + flags + c_tool.EH + (no_os if f.endswith("loslib.c") else [])
                              + ["-c", f, "-o", o])
        objs.append(o)
    subprocess.check_call([cxx] + t + ["-O2", c_tool.EH[0]] + objs + ["-lm", "-lunwind", "-lwasi-emulated-signal",
                          "-lwasi-emulated-process-clocks", "-s", "-Wl,-z,stack-size=8388608", "-o", out])
    os.chmod(out, 0o644)
    print(f"{out}: {os.path.getsize(out)} bytes")


if __name__ == "__main__":
    main()
