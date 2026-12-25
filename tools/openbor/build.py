#!/usr/bin/env python3
"""The OpenBOR port's two C tools for the browser (wasm32-wasi): openbor_mkimage.wasm, which makes a
game's image, and openbor_pakmusic.wasm, which turns its Ogg music into the engine's own.

  tools/openbor/build.py <port checkout> <out folder> [licences file] [--only mkimage|pakmusic]
  tools/openbor/build.py --sources <port checkout>       (their sources' SHA-256, nothing built)

openbor_mkimage is the engine itself (its picture and sprite code), so the image is the one the
engine would make on the console; its files and include folders are read from the port's
port/pc/Makefile. Both are linked with the libraries below, built unchanged from their projects'
GitHub tags into build/openbor/src (git clone). The licences file gets their notices.

libpng leaves a damaged picture with longjmp, and the tool then goes on without it: that takes
WebAssembly's exceptions, in the form browsers have had since 2021-22, and a wasi-sdk with them:
35, fetched into build/wasi35 if not there (WASI_SDK names one that is somewhere else).
"""
import concurrent.futures
import glob
import hashlib
import os
import re
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
B = os.path.join(ROOT, "build", "openbor")
SDK = "wasi-sdk-35.0-x86_64-linux"
JUMP = ["-mllvm", "-wasm-enable-sjlj", "-mllvm", "-wasm-use-legacy-eh=true"]
LIBS = {                          # (repository, tag, its licence)
    "zlib": ("https://github.com/madler/zlib", "v1.3.1", "LICENSE"),
    "libpng": ("https://github.com/pnggroup/libpng", "v1.6.47", "LICENSE"),
    "ogg": ("https://github.com/xiph/ogg", "v1.3.5", "COPYING"),
    "vorbis": ("https://github.com/xiph/vorbis", "v1.3.7", "COPYING"),
}
ZLIB = "adler32 crc32 inffast inflate inftrees zutil".split()
PNG = "png pngerror pngget pngmem pngpread pngread pngrio pngrtran pngrutil pngset pngtrans".split()
PAKMUSIC = ["port/pc/pakmusic.c", "third_party/openbor/source/adpcmlib/adpcm.c"]
OGG_TYPES = """#ifndef __CONFIG_TYPES_H__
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


def sdk():
    if os.environ.get("WASI_SDK"):
        return os.environ["WASI_SDK"]
    root = os.path.join(ROOT, "build", "wasi35", SDK)
    if not os.path.isdir(root):
        os.makedirs(os.path.dirname(root), exist_ok=True)
        rel = "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-35"
        subprocess.check_call(f"curl -fsSL {rel}/{SDK}.tar.gz | tar xz -C {os.path.dirname(root)}", shell=True)
    return root


def lib(name):
    d = os.path.join(B, "src", name)
    if not os.path.isdir(d):
        os.makedirs(os.path.dirname(d), exist_ok=True)
        url, tag, _ = LIBS[name]
        subprocess.check_call(["git", "-c", "advice.detachedHead=false", "clone", "-q", "--depth", "1", "-b", tag, url, d])
    return d


def engine(port):
    """the engine's files and include folders, as port/pc/Makefile lists them (make itself says)"""
    os.makedirs(B, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", suffix=".mk", dir=B) as f:
        f.write("include port/pc/Makefile\n$(info SRCS=$(SRCS))\n$(info INC=$(INCDIRS))\nnothing: ;\n")
        f.flush()
        said = subprocess.check_output(["make", "-s", "-f", f.name, "nothing"], cwd=port, text=True)
    srcs = re.search(r"^SRCS=(.*)", said, re.M).group(1).split()
    # (the sound mixer wants Vorbis, and no picture needs it: what the tool does not reach is left out)
    return [s for s in srcs if not s.endswith("/soundmix.c")] + ["port/pc/mkimage.c"], re.search(r"^INC=(.*)", said, re.M).group(1).split()


def sources(port):
    srcs, inc = engine(port)
    names = set(srcs + PAKMUSIC)
    for i in inc:
        names |= {os.path.relpath(h, port) for h in glob.glob(os.path.join(port, i, "*.h"))}
    h = hashlib.sha256(open(os.path.abspath(__file__), "rb").read())
    for n in sorted(names):
        h.update(n.encode() + b"\0" + open(os.path.join(port, n), "rb").read())
    return h.hexdigest()


def link(out, name, jobs, last):
    """jobs: [(source, flags)]; last: what the link takes besides"""
    cc = [os.path.join(sdk(), "bin", "clang"), "--target=wasm32-wasip1", "-w"]
    with tempfile.TemporaryDirectory(prefix=name + "-", dir=B) as tmp:
        def one(k):
            o = os.path.join(tmp, f"{k}.o")
            subprocess.check_call(cc + ["-O2"] + jobs[k][1] + ["-c", jobs[k][0], "-o", o])
            return o
        with concurrent.futures.ThreadPoolExecutor(2) as ex:
            objs = list(ex.map(one, range(len(jobs))))
        wasm = os.path.join(out, name + ".wasm")
        subprocess.check_call(cc + ["-O2"] + objs + last + ["-lm", "-s", "-Wl,--gc-sections", "-o", wasm])
    os.chmod(wasm, 0o644)
    print(f"{wasm}: {os.path.getsize(wasm)} bytes, sha256 {hashlib.sha256(open(wasm, 'rb').read()).hexdigest()}")


def mkimage(port, out):
    zlib, png = lib("zlib"), lib("libpng")
    gen = os.path.join(B, "inc")
    os.makedirs(gen, exist_ok=True)
    shutil.copy(os.path.join(png, "scripts", "pnglibconf.h.prebuilt"), os.path.join(gen, "pnglibconf.h"))
    libs = JUMP + ["-I" + gen, "-I" + zlib, "-I" + png]
    srcs, inc = engine(port)
    flags = ["-std=gnu99", "-fno-common", "-ffunction-sections", "-fdata-sections", "-DGNW", "-DLINUX", "-DGNW_NO_MAIN",
             "-D_WASI_EMULATED_MMAN", "-D_WASI_EMULATED_SIGNAL", "-D_WASI_EMULATED_PROCESS_CLOCKS",
             f"-ffile-prefix-map={port}=."] + ["-I" + os.path.join(port, i) for i in inc] + libs
    jobs = [(os.path.join(port, s), flags) for s in srcs]
    jobs += [(os.path.join(zlib, f + ".c"), libs + ["-DZ_HAVE_UNISTD_H"]) for f in ZLIB]
    jobs += [(os.path.join(png, f + ".c"), libs + ["-DPNG_NO_CONFIG_H"]) for f in PNG]
    link(out, "openbor_mkimage", jobs, JUMP + ["-Wl,--wrap=malloc", "-lsetjmp", "-lwasi-emulated-mman", "-lwasi-emulated-signal",
                                              "-lwasi-emulated-process-clocks", "-Wl,-z,stack-size=8388608"])


def pakmusic(port, out):
    ogg, vorbis = lib("ogg"), lib("vorbis")
    gen = os.path.join(B, "inc", "ogg")
    os.makedirs(gen, exist_ok=True)
    with open(os.path.join(gen, "config_types.h"), "w") as f:
        f.write(OGG_TYPES)
    inc = ["-I" + os.path.dirname(gen), "-I" + os.path.join(ogg, "include"), "-I" + os.path.join(vorbis, "include"), "-I" + os.path.join(vorbis, "lib")]
    jobs = [(os.path.join(port, s), ["-std=gnu11", "-O3", "-ffast-math", "-I" + os.path.join(port, os.path.dirname(PAKMUSIC[1]))] + inc) for s in PAKMUSIC]
    jobs += [(os.path.join(ogg, "src", f), inc) for f in ("bitwise.c", "framing.c")]
    # libvorbis and libvorbisfile (not the encoder, nor its test and debug programs)
    jobs += [(f, inc) for f in sorted(glob.glob(os.path.join(vorbis, "lib", "*.c")))
             if os.path.basename(f) not in ("barkmel.c", "tone.c", "psytune.c", "misc.c", "vorbisenc.c")]
    link(out, "openbor_pakmusic", jobs, ["-Wl,-z,stack-size=1048576"])


def main():
    a = sys.argv[1:]
    if a[:1] == ["--sources"]:
        print(sources(os.path.abspath(a[1])))
        return
    only = None
    if "--only" in a:
        i = a.index("--only")
        only = a[i + 1]
        del a[i:i + 2]
    port, out = os.path.abspath(a[0]), os.path.abspath(a[1])
    os.makedirs(out, exist_ok=True)
    for f in (mkimage, pakmusic):
        if only in (None, f.__name__):
            f(port, out)
    if len(a) > 2:
        with open(a[2], "w") as f:
            for name, (url, tag, lic) in LIBS.items():
                f.write(f"{name} {tag} ({url})\n\n{open(os.path.join(lib(name), lic)).read().strip()}\n\n{'-' * 72}\n\n")


if __name__ == "__main__":
    main()
