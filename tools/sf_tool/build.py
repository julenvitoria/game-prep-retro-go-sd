#!/usr/bin/env python3
"""Build sf_tool (sf_tool.c) with libsndfile 1.2.2, libvorbis 1.3.7 and libogg 1.3.5, the
versions in PyPI's soundfile 0.14 wheels, for the page (wasm32-wasi) or this machine.

  tools/sf_tool/build.py wasm OUT.wasm      (clang 18 + wasi-sdk 22's sysroot, as c_tool)
  tools/sf_tool/build.py native OUT         (this machine's cc, to compare with soundfile)

Sources are cloned at those tags into build/sf_src/ (each in its own folder, nothing run from
them); config.h and config_types.h stand in for their CMake steps. Only what Ogg Vorbis needs
is on: flac.c and ogg_opus.c are built as libsndfile builds them without those libraries.
"""
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SRC = os.path.join(ROOT, "build", "sf_src")
REPOS = {"libsndfile": ("https://github.com/libsndfile/libsndfile", "1.2.2"),
         "vorbis": ("https://github.com/xiph/vorbis", "v1.3.7"),
         "ogg": ("https://github.com/xiph/ogg", "v1.3.5")}

OGG = ["src/bitwise.c", "src/framing.c"]
VORBIS = [f"lib/{n}.c" for n in ("mdct smallft block envelope window lsp lpc analysis synthesis psy "
                                  "info floor1 floor0 res0 mapping0 registry codebook sharedbook "
                                  "lookup bitrate vorbisenc").split()]
SNDFILE = [f"src/{n}" for n in (
    "ALAC/ALACBitUtilities.c ALAC/ag_dec.c ALAC/ag_enc.c ALAC/alac_decoder.c ALAC/alac_encoder.c "
    "ALAC/dp_dec.c ALAC/dp_enc.c ALAC/matrix_dec.c ALAC/matrix_enc.c G72x/g721.c G72x/g723_16.c "
    "G72x/g723_24.c G72x/g723_40.c G72x/g72x.c GSM610/add.c GSM610/code.c GSM610/decode.c "
    "GSM610/gsm_create.c GSM610/gsm_decode.c GSM610/gsm_destroy.c GSM610/gsm_encode.c "
    "GSM610/gsm_option.c GSM610/long_term.c GSM610/lpc.c GSM610/preprocess.c GSM610/rpe.c "
    "GSM610/short_term.c GSM610/table.c aiff.c alac.c alaw.c au.c audio_detect.c avr.c broadcast.c "
    "caf.c cart.c chanmap.c chunk.c command.c common.c dither.c double64.c dwd.c dwvw.c file_io.c "
    "flac.c float32.c g72x.c gsm610.c htk.c id3.c ima_adpcm.c ima_oki_adpcm.c interleave.c ircam.c "
    "macos.c mat4.c mat5.c mpc2k.c mpeg.c mpeg_decode.c mpeg_l3_encode.c ms_adpcm.c nist.c "
    "nms_adpcm.c ogg.c ogg_opus.c ogg_pcm.c ogg_speex.c ogg_vcomment.c ogg_vorbis.c paf.c pcm.c "
    "pvf.c raw.c rf64.c rx2.c sd2.c sds.c sndfile.c strings.c svx.c txw.c ulaw.c voc.c "
    "vox_adpcm.c w64.c wav.c wavlike.c windows.c wve.c xi.c").split()]
NO_XIPH = {"src/flac.c", "src/ogg_opus.c"}


def fetch():
    for name, (url, tag) in REPOS.items():
        d = os.path.join(SRC, name)
        if not os.path.isdir(d):
            os.makedirs(SRC, exist_ok=True)
            subprocess.check_call(["git", "clone", "-q", "--depth", "1", "--branch", tag, url, d])


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ("wasm", "native"):
        sys.exit(__doc__)
    kind, out = sys.argv[1], os.path.abspath(sys.argv[2])
    fetch()
    if kind == "wasm":
        sys.path.insert(0, os.path.join(ROOT, "tools", "c_tool"))
        import build as c_tool
        cc = ["clang"] + c_tool.toolchain()
    else:
        cc = [os.environ.get("CC", "cc")]
    inc = ["-I" + HERE, "-I" + os.path.join(SRC, "ogg", "include"),
           "-I" + os.path.join(SRC, "vorbis", "include"), "-I" + os.path.join(SRC, "vorbis", "lib"),
           "-I" + os.path.join(SRC, "libsndfile", "include"), "-I" + os.path.join(SRC, "libsndfile", "src")]
    flags = ["-O2", "-w", "-DHAVE_CONFIG_H"]
    with tempfile.TemporaryDirectory(dir=os.path.join(ROOT, "build")) as tmp:
        objs = []
        for lib, files in (("ogg", OGG), ("vorbis", VORBIS), ("libsndfile", SNDFILE)):
            for f in files:
                o = os.path.join(tmp, f"{len(objs)}.o")
                extra = ["-DHAVE_EXTERNAL_XIPH_LIBS=0"] if lib == "libsndfile" and f in NO_XIPH else []
                subprocess.check_call(cc + flags + inc + extra + ["-c", os.path.join(SRC, lib, f), "-o", o])
                objs.append(o)
        o = os.path.join(tmp, "sf_tool.o")
        subprocess.check_call(cc + flags + inc + ["-c", os.path.join(HERE, "sf_tool.c"), "-o", o])
        link = cc + ["-O2", o] + objs + ["-lm", "-o", out]
        if kind == "wasm":
            link.insert(-2, "-Wl,-z,stack-size=1048576")
        subprocess.check_call(link)
    os.chmod(out, 0o644 if kind == "wasm" else 0o755)
    print(f"{out}: {os.path.getsize(out)} bytes")


if __name__ == "__main__":
    main()
