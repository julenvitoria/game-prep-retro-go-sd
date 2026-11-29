#!/bin/sh
# A port's small C tool (Wolf3D's wf_render, VVVVVV's vv_render) for the browser (wasm32-wasi).
#
#   tools/c_tool/build.sh <port checkout> <out.wasm> <compiler flags and sources, from the port's root>
#
# Built with the flags of the port's own tools/build_renderers.sh, by clang 18 with the WASI
# sysroot of wasi-sdk 22 (fetched from its GitHub release into build/wasi if not there, as for
# whd_gen). The page runs it where the port's packer would run the native program.
set -e
PORT=$(cd "$1" && pwd); OUT=$(cd "$(dirname "$2")" && pwd)/$(basename "$2"); shift 2
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd)
W=$ROOT/build/wasi
REL=https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-22
if [ ! -d "$W/wasi-sysroot" ]; then
  mkdir -p "$W"
  curl -fsSL "$REL/wasi-sysroot-22.0.tar.gz" | tar xz -C "$W"
  curl -fsSL "$REL/libclang_rt.builtins-wasm32-wasi-22.0.tar.gz" | tar xz -C "$W"
fi
RD=$W/rd; mkdir -p "$RD/lib"
[ -d "$RD/include" ] || cp -r "$(clang -print-resource-dir)/include" "$RD/"
[ -d "$RD/lib/wasi" ] || cp -r "$W/lib/wasi" "$RD/lib/"
cd "$PORT"
clang --target=wasm32-wasi --sysroot="$W/wasi-sysroot" -resource-dir "$RD" "$@" -lm \
  -Wl,-z,stack-size=8388608 -o "$OUT"
chmod 644 "$OUT"
echo "$OUT: $(wc -c < "$OUT") bytes"
