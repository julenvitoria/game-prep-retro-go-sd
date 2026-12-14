"""The part of soundfile (Python's libsndfile binding, 0.14) that gmrunner's pack.py uses, for
the page: Pyodide has no libsndfile, so each call runs sf_tool (tools/sf_tool/sf_tool.c: the
same libsndfile 1.2.2, libvorbis 1.3.7 and libogg 1.3.5 as PyPI's soundfile wheels, called the
way soundfile calls them) as WebAssembly, through runner.py's subprocess bridge.

  read(file, dtype="int16", always_2d=...)   -> (frames x channels int16 array, samplerate)
  info(file).duration / .frames / .samplerate / .channels
  SoundFile(path, "w", rate, channels, format="OGG", subtype="VORBIS", compression_level=L)
      .write(float32 frames) ... close: Ogg Vorbis, written in the same blocks as given

file: a path or a file object (io.BytesIO). SF_TOOL (the environment) names another sf_tool,
e.g. a native build to compare with the real soundfile.
"""
import os
import subprocess
import tempfile

import numpy as np

__version__ = "0.14.0"
__libsndfile_version__ = "1.2.2"
_TOOL = os.environ.get("SF_TOOL") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "sf_tool.wasm")

SEEK_SET, SEEK_CUR, SEEK_END = 0, 1, 2


class LibsndfileError(RuntimeError):
    pass


def _run(*args):
    r = subprocess.run([_TOOL] + [str(a) for a in args], stdout=subprocess.PIPE,
                       stderr=subprocess.STDOUT, text=True)
    if r.returncode != 0:
        raise LibsndfileError((r.stdout or "").strip() or f"sf_tool: exit {r.returncode}")
    lines = [ln for ln in (r.stdout or "").splitlines() if ln.strip()]
    return lines[-1] if lines else ""


def _temp(suffix=""):
    fd, path = tempfile.mkstemp(suffix=suffix)
    os.close(fd)
    return os.path.abspath(path)


class _Source:
    """a path as it is, or a file object's bytes in a temporary file"""

    def __init__(self, file):
        self.tmp = None
        if isinstance(file, (str, bytes, os.PathLike)):
            self.path = os.path.abspath(os.fsdecode(file))
        else:
            self.tmp = self.path = _temp(".snd")
            with open(self.path, "wb") as f:
                f.write(file.read())

    def __enter__(self):
        return self.path

    def __exit__(self, *exc):
        if self.tmp:
            os.remove(self.tmp)


class _SoundFileInfo:
    def __init__(self, frames, samplerate, channels):
        self.frames, self.samplerate, self.channels = frames, samplerate, channels
        self.duration = frames / samplerate if samplerate else 0.0


def info(file, verbose=False):
    with _Source(file) as path:
        frames, rate, channels = (int(x) for x in _run("info", path).split()[:3])
    return _SoundFileInfo(frames, rate, channels)


def read(file, frames=-1, start=0, stop=None, dtype="float64", always_2d=False,
         fill_value=None, out=None, samplerate=None, channels=None, format=None,
         subtype=None, endian=None, closefd=True):
    if dtype != "int16" or frames != -1 or start or stop is not None or out is not None:
        raise NotImplementedError("sf_tool's soundfile reads whole files as int16")
    raw = _temp(".raw")
    try:
        with _Source(file) as path:
            n, rate, ch = (int(x) for x in _run("read", path, raw).split()[:3])
        with open(raw, "rb") as f:
            a = np.frombuffer(f.read(), dtype="<i2").copy()
    finally:
        os.remove(raw)
    a = a[:n * ch].reshape(n, ch)
    if not always_2d and ch == 1:
        a = a[:, 0]
    return a, rate


def available_formats():
    return {"OGG": "OGG (OGG Container format)"}


def available_subtypes(format=None):
    return {"VORBIS": "Vorbis"} if format in (None, "OGG") else {}


class SoundFile:
    """write mode, Ogg Vorbis only: the frames are kept and encoded at close()"""

    def __init__(self, file, mode="r", samplerate=None, channels=None, subtype=None,
                 endian=None, format=None, closefd=True, compression_level=None,
                 bitrate_mode=None):
        if mode != "w" or (format or "").upper() != "OGG" or (subtype or "VORBIS").upper() != "VORBIS":
            raise NotImplementedError("sf_tool's soundfile writes Ogg Vorbis files only")
        if not isinstance(file, (str, bytes, os.PathLike)):
            raise NotImplementedError("sf_tool's soundfile writes to a path")
        self.name = os.path.abspath(os.fsdecode(file))
        self.samplerate, self.channels = int(samplerate), int(channels)
        self.compression_level = compression_level
        self._blocks = []
        self.closed = False

    def write(self, data):
        a = np.ascontiguousarray(data, dtype=np.float32)
        if a.ndim == 1:
            a = a.reshape(-1, 1)
        if a.shape[1] != self.channels:
            raise ValueError(f"Invalid shape: {a.shape!r} (Expected {self.channels} channels)")
        self._blocks.append(a)

    def close(self):
        if self.closed:
            return
        self.closed = True
        sizes = [len(b) for b in self._blocks]
        block = sizes[0] if sizes else 1
        if any(s != block for s in sizes[:-1]) or (sizes and sizes[-1] > block):
            raise NotImplementedError("sf_tool's soundfile writes equal blocks (the last may be shorter)")
        raw = _temp(".f32")
        try:
            with open(raw, "wb") as f:
                for b in self._blocks:
                    f.write(b.astype("<f4").tobytes())
            level = -1 if self.compression_level is None else self.compression_level
            _run("write", raw, self.name, self.samplerate, self.channels, repr(float(level)), block)
        finally:
            os.remove(raw)
            self._blocks = []

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        if exc[0] is None:
            self.close()
        else:
            self.closed = True
