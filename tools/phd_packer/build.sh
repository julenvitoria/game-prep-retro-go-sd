#!/bin/sh
# phd_packer.wasm: OpenLara's GBA packer (Tomb Raider .PHD -> .PKD) for the browser.
#
#   tools/phd_packer/build.sh <openlara-retro-go-sd checkout> <openlara commit | checkout> <out.wasm>
#
# The sources are prepared by prepare.py exactly as the port's phd_to_pkd.py prepares them,
# then built with the flags of the port's Makefile, for wasm32-wasi (clang 18 + wasi-sdk 22's
# sysroot, fetched from its GitHub release into build/wasi if not there; the same as whd_gen).
set -e
PORT=$1; OL=$2; OUT=$3
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd)
W=$ROOT/build/wasi; SRC=$ROOT/build/phd_packer
REL=https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-22
if [ ! -d "$W/wasi-sysroot" ]; then
  mkdir -p "$W"
  curl -fsSL "$REL/wasi-sysroot-22.0.tar.gz" | tar xz -C "$W"
  curl -fsSL "$REL/libclang_rt.builtins-wasm32-wasi-22.0.tar.gz" | tar xz -C "$W"
fi
RD=$W/rd; mkdir -p "$RD/lib"
[ -d "$RD/include" ] || cp -r "$(clang -print-resource-dir)/include" "$RD/"
[ -d "$RD/lib/wasi" ] || cp -r "$W/lib/wasi" "$RD/lib/"

rm -rf "$SRC"
python3 "$HERE/prepare.py" "$PORT" "$OL" "$SRC"
T="--target=wasm32-wasi --sysroot=$W/wasi-sysroot -resource-dir $RD"
cd "$SRC"
for c in libimagequant blur kmeans mediancut mempool nearest pam; do
  clang $T -O2 -std=c11 -w -I. -Ilibimagequant -c "libimagequant/$c.c" -o "libimagequant/$c.o"
done
clang++ $T -O2 -std=c++17 -fno-exceptions -fno-rtti -Wno-c++11-narrowing -w -I. -Ilibimagequant \
  -o "$OUT" main_unix.cpp libimagequant/*.o -lm -Wl,-z,stack-size=8388608
echo "$OUT: $(wc -c < "$OUT") bytes"
