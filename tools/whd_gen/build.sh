#!/bin/sh
# whd_gen.wasm: rp2040-doom's WAD -> WHD converter for the browser (wasm32-wasi).
#
#   tools/whd_gen/build.sh <rp2040-doom checkout> <out.wasm>
#
# The sources are compiled unchanged, with wasm_compat.h forced in (no C++ exceptions in
# WASI; x86's clz(0); libstdc++'s priority_queue order), so the .whd is byte-identical to
# the native `make convert` build. Needs clang + wasm-ld (LLVM 18) and the WASI sysroot of
# wasi-sdk 22, fetched from its GitHub release into build/wasi if not there.
set -e
E=$(cd "$1" && pwd); OUT=$2
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd)
W=$ROOT/build/wasi; O=$W/obj
REL=https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-22
if [ ! -d "$W/wasi-sysroot" ]; then
  mkdir -p "$W"
  curl -fsSL "$REL/wasi-sysroot-22.0.tar.gz" | tar xz -C "$W"
  curl -fsSL "$REL/libclang_rt.builtins-wasm32-wasi-22.0.tar.gz" | tar xz -C "$W"
fi
# clang's own headers + the wasm32 builtins, as one resource dir
RD=$W/rd; mkdir -p "$RD/lib" "$O"
[ -d "$RD/include" ] || cp -r "$(clang -print-resource-dir)/include" "$RD/"
[ -d "$RD/lib/wasi" ] || cp -r "$W/lib/wasi" "$RD/lib/"

INC="-I$E/src -I$E/src/doom -I$E/src/whd_gen -I$E/src/adpcm-xq -DIS_WHD_GEN=1"
T="--target=wasm32-wasi --sysroot=$W/wasi-sysroot -resource-dir $RD -include $HERE/wasm_compat.h"
for c in tiny_huff musx_decoder image_decoder; do clang $T -O2 -w $INC -c "$E/src/$c.c" -o "$O/$c.o"; done
clang $T -O2 -w $INC -c "$E/src/adpcm-xq/adpcm-lib.c" -o "$O/adpcm-lib.o"
clang++ $T -O2 -std=gnu++17 -w -fno-exceptions $INC \
  $(for f in whd_gen mus2seq huff lodepng compress_mus wad; do echo "$E/src/whd_gen/$f.cpp"; done) \
  "$O/tiny_huff.o" "$O/musx_decoder.o" "$O/image_decoder.o" "$O/adpcm-lib.o" \
  -Wl,-z,stack-size=8388608 -o "$OUT"
echo "$OUT: $(wc -c < "$OUT") bytes"
