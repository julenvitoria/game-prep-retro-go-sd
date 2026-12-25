"""The page's `soundfile`: the calls GameMaker's packer (gmrunner's tools/pack.py) makes, over
libsndfile built for WebAssembly (sndfile.wasm, tools/sndfile/build.py).

Pyodide has no libsndfile, which is what Python's `soundfile` module wraps. This module sits
beside pack.py in the page (games/gmr/tools/, from tools/vendor.py) and takes its place: the same
names, arguments and results, for what pack.py uses --

    soundfile.read(BytesIO, dtype="int16", always_2d=True) -> (frames x channels array, rate)
    (or "float32". In int16 an Ogg's samples past full scale are clipped: libsndfile 1.2.2 alone
    changes their sign, a click in a loud sound)
    soundfile.info(BytesIO).duration (and .samplerate, .channels, .frames)
    with soundfile.SoundFile(path, "w", rate, channels, format="OGG", subtype="VORBIS",
                             compression_level=level) as f: f.write(float32 frames)

-- each a run of sndfile.wasm (main.c), which makes the calls `soundfile` makes, in its order.
The program runs through runner.py's bridge: subprocess.run of a .wasm goes to the page.
"""
import os
import subprocess

import numpy as np

__version__ = "0.14.0 (page: libsndfile in WebAssembly)"
__libsndfile_version__ = "1.2.2"

_WASM = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sndfile.wasm")
_FORMATS = {"OGG": 0x200000, "WAV": 0x010000}
_SUBTYPES = {"VORBIS": 0x0060, "PCM_16": 0x0002, "FLOAT": 0x0006}
_n = 0


class LibsndfileError(RuntimeError):
    pass


def _tmp(ext):
    """a name no file has yet (the page returns only the files a program made)"""
    global _n
    while True:
        _n += 1
        p = f"/tmp/sndfile-{os.getpid()}-{_n}{ext}"
        if not os.path.exists(p):
            return p


def _run(*args):
    r = subprocess.run([_WASM, *map(str, args)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if r.returncode != 0:
        raise LibsndfileError((r.stdout or "").strip() or f"sndfile.wasm: exit {r.returncode}")
    return r.stdout


def _source(file):
    """the bytes to decode, in a file of their own"""
    if hasattr(file, "read"):
        data = file.read()
    else:
        with open(file, "rb") as f:
            data = f.read()
    p = _tmp(".in")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "wb") as f:
        f.write(data)
    return p


class _Info:
    def __init__(self, samplerate, channels, frames):
        self.samplerate, self.channels, self.frames = samplerate, channels, frames
        self.duration = float(frames) / samplerate if samplerate else 0.0


def info(file, verbose=False):
    p = _source(file)
    try:
        rate, ch, frames = (int(x) for x in _run("info", p).split()[:3])
    finally:
        os.remove(p)
    return _Info(rate, ch, frames)


def read(file, frames=-1, start=0, stop=None, dtype="float64", always_2d=False, fill_value=None,
         out=None, samplerate=None, channels=None, format=None, subtype=None, endian=None, closefd=True):
    if (frames, start, stop, out) != (-1, 0, None, None) or dtype not in ("int16", "float32"):
        raise NotImplementedError("the page's soundfile reads whole files as int16 or float32 only")
    p = _source(file)
    raw = _tmp(".raw")
    try:
        rate, ch, got = (int(x) for x in _run("read" if dtype == "int16" else "readf", p, raw).split()[:3])
        s = np.fromfile(raw, dtype="<i2" if dtype == "int16" else "<f4")
    finally:
        os.remove(p)
        if os.path.exists(raw):
            os.remove(raw)
    s = s[:got * ch].reshape(-1, ch)
    if not always_2d and ch == 1:
        s = s[:, 0]
    return s, rate


class SoundFile:
    def __init__(self, file, mode="r", samplerate=None, channels=None, subtype=None, endian=None,
                 format=None, closefd=True, compression_level=None, bitrate_mode=None):
        if mode != "w" or not isinstance(file, str):
            raise NotImplementedError("the page's SoundFile writes files only")
        fmt = _FORMATS[(format or "WAV").upper()] | _SUBTYPES[(subtype or "VORBIS").upper()]
        self.name, self.samplerate, self.channels = file, samplerate, channels
        self._args = [samplerate, channels, hex(fmt), "-" if compression_level is None else repr(float(compression_level))]
        self._pcm = _tmp(".f32")
        os.makedirs(os.path.dirname(self._pcm), exist_ok=True)
        self._f = open(self._pcm, "wb")
        self.closed = False

    def write(self, data):
        self._f.write(np.ascontiguousarray(data, dtype=np.float32).tobytes())

    def close(self):
        if self.closed:
            return
        self.closed = True
        self._f.close()
        made = _tmp(os.path.splitext(self.name)[1])
        try:
            _run("write", self._pcm, made, *self._args)
            with open(made, "rb") as a, open(self.name, "wb") as b:
                b.write(a.read())
        finally:
            for p in (self._pcm, made):
                if os.path.exists(p):
                    os.remove(p)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
