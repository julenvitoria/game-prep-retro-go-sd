#!/usr/bin/env python3
"""sndfile.wasm: libsndfile, with libvorbis and libogg, for the browser (wasm32-wasi).

  tools/sndfile/build.py <out.wasm>

GameMaker's packer (gmrunner's tools/pack.py) decodes and encodes Ogg Vorbis with the Python
`soundfile` module, which is libsndfile. Pyodide has no libsndfile, so the page gives the packer
a `soundfile` module of its own (tools/sndfile/soundfile.py, the few calls pack.py makes) that
runs this program: libsndfile 1.2.2, libvorbis 1.3.7 and libogg 1.3.5 -- the versions the
`soundfile` wheels bundle -- built unchanged from their releases, so a sound decodes to the same
samples as on a PC. main.c is the command line (info / read / write).

Sources from the projects' GitHub tags into build/sndfile/src (git clone). libsndfile's config.h
comes from its own CMake configure for wasm32 (sizes, endianness), with the Xiph libraries
on; only FLAC and Opus are left out (stub.c: they are refused as unsupported formats).
Built by clang 18 with wasi-sdk 22's sysroot, as the other tools (tools/c_tool/build.py).
"""
import glob
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "tools", "c_tool"))
import build as c_tool  # noqa: E402

B = os.path.join(ROOT, "build", "sndfile")
SOURCES = {                       # (repository, tag)
    "ogg": ("https://github.com/xiph/ogg", "v1.3.5"),
    "vorbis": ("https://github.com/xiph/vorbis", "v1.3.7"),
    "libsndfile": ("https://github.com/libsndfile/libsndfile", "1.2.2"),
}
CONFIG_TYPES = """#ifndef __CONFIG_TYPES_H__
#define __CONFIG_TYPES_H__
#include <stdint.h>
typedef int16_t ogg_int16_t;
typedef uint16_t ogg_uint16_t;
typedef int32_t ogg_int32_t;
typedef uint32_t ogg_uint32_t;
typedef int64_t ogg_int64_t;
typedef uint64_t ogg_uint64_t;
#endif
"""


def fetch():
    for name, (url, tag) in SOURCES.items():
        d = os.path.join(B, "src", name)
        if not os.path.isdir(d):
            subprocess.check_call(["git", "-c", "advice.detachedHead=false", "clone", "-q", "--depth", "1",
                                   "-b", tag, url, d])
    return {n: os.path.join(B, "src", n) for n in SOURCES}


def configure(t, src):
    """libsndfile's config.h for wasm32, by its CMake (sizes and the like probed for the
    target); then with the Xiph libraries on (HAVE_EXTERNAL_XIPH_LIBS)"""
    inc = os.path.join(B, "inc")
    out = os.path.join(inc, "config.h")
    if os.path.exists(out):
        return inc
    sysroot = t[t.index("-resource-dir") - 1].split("=", 1)[1]
    rd = t[t.index("-resource-dir") + 1]
    tc = os.path.join(B, "tc.cmake")
    with open(tc, "w") as f:
        f.write("set(CMAKE_SYSTEM_NAME WASI)\nset(CMAKE_SYSTEM_PROCESSOR wasm32)\n"
                "set(CMAKE_C_COMPILER clang)\nset(CMAKE_C_COMPILER_TARGET wasm32-wasi)\n"
                f"set(CMAKE_SYSROOT {sysroot})\nset(CMAKE_C_FLAGS \"-resource-dir {rd}\")\n"
                "set(CMAKE_TRY_COMPILE_TARGET_TYPE STATIC_LIBRARY)\n")
    cfg = os.path.join(B, "cfg")
    subprocess.check_call(["cmake", "-S", src["libsndfile"], "-B", cfg, "-DCMAKE_TOOLCHAIN_FILE=" + tc,
                           "-DBUILD_PROGRAMS=OFF", "-DBUILD_EXAMPLES=OFF", "-DBUILD_TESTING=OFF",
                           "-DENABLE_EXTERNAL_LIBS=OFF", "-DENABLE_MPEG=OFF", "-DENABLE_CPACK=OFF",
                           "-DBUILD_SHARED_LIBS=OFF", "-DENABLE_PACKAGE_CONFIG=OFF",
                           "-DINSTALL_MANPAGES=OFF"], stdout=subprocess.DEVNULL)
    text = open(os.path.join(cfg, "src", "config.h")).read()
    if "#define HAVE_EXTERNAL_XIPH_LIBS 0" not in text:
        sys.exit("libsndfile's config.h: no HAVE_EXTERNAL_XIPH_LIBS to turn on")
    os.makedirs(os.path.join(inc, "ogg"), exist_ok=True)
    with open(os.path.join(inc, "ogg", "config_types.h"), "w") as f:
        f.write(CONFIG_TYPES)
    for h in glob.glob(os.path.join(cfg, "include", "*.h")):      # sndfile.h
        with open(h) as a, open(os.path.join(inc, os.path.basename(h)), "w") as b:
            b.write(a.read())
    with open(out, "w") as f:
        f.write(text.replace("#define HAVE_EXTERNAL_XIPH_LIBS 0", "#define HAVE_EXTERNAL_XIPH_LIBS 1"))
    return inc


def main():
    out = os.path.abspath(sys.argv[1])
    t = c_tool.toolchain()
    src = fetch()
    inc = configure(t, src)
    ogg, vorbis, snd = src["ogg"], src["vorbis"], os.path.join(src["libsndfile"], "src")
    files = [os.path.join(ogg, "src", f) for f in ("bitwise.c", "framing.c")]
    # libvorbis, libvorbisenc and libvorbisfile (not its test and debug programs)
    files += [f for f in sorted(glob.glob(os.path.join(vorbis, "lib", "*.c")))
              if os.path.basename(f) not in ("barkmel.c", "tone.c", "psytune.c", "misc.c")]
    # libsndfile: every format and codec of its own; FLAC and Opus not (stub.c)
    for f in sorted(glob.glob(os.path.join(snd, "*.c")) + glob.glob(os.path.join(snd, "*", "*.c"))):
        b = os.path.basename(f)
        if b.startswith("test_") or b.endswith("_test.c") or b in ("flac.c", "ogg_opus.c"):
            continue
        files.append(f)
    files += [os.path.join(HERE, "stub.c"), os.path.join(HERE, "main.c")]
    obj = os.path.join(B, "obj")
    os.makedirs(obj, exist_ok=True)
    objs = []
    flags = ["-O2", "-w", "-I" + inc, "-I" + os.path.join(ogg, "include"), "-I" + os.path.join(vorbis, "include"),
             "-I" + os.path.join(vorbis, "lib"), "-I" + snd, "-I" + os.path.join(src["libsndfile"], "include")]
    for i, f in enumerate(files):
        o = os.path.join(obj, f"{i}_{os.path.basename(f)[:-2]}.o")
        subprocess.check_call(["clang"] + t + flags + ["-c", f, "-o", o])
        objs.append(o)
    subprocess.check_call(["clang"] + t + ["-O2"] + objs + ["-lm", "-s", "-Wl,-z,stack-size=1048576", "-o", out])
    os.chmod(out, 0o644)
    print(f"{out}: {os.path.getsize(out)} bytes")


if __name__ == "__main__":
    main()
