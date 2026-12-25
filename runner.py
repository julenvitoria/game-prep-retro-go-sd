"""Runs one game's extractor as its Makefile would: from inside its folder, with its argv.

Shared by the page (worker.js loads it into Pyodide) and by tools/run_local.py, so a local
run exercises exactly what the browser does. The game's files and the ROM are already in
place under `root` (a folder in Pyodide's in-memory file system, or a temporary one).
"""
import contextlib
import io
import json
import os
import runpy
import subprocess
import sys


def _wasm_bridge():
    """A packer that runs a native program of its port (Wolf3D's wf_render, VVVVVV's
    vv_render) is given that program built for WebAssembly (`--renderer x.wasm`): its
    subprocess.run of a .wasm goes to the page's runner (worker.js registers it as the module
    gwx_wasi), which runs it on the files its arguments name and writes back what it wrote.
    One that runs another Python script of its own (OpenBOR's prepare.py) gets it run here, as
    there are no processes in Pyodide. Anything else is the real subprocess.run (none there)."""
    try:
        import gwx_wasi
    except ImportError:
        return None
    real = subprocess.run

    def script(args):
        out, code = io.StringIO(), 0
        before, argv, path = set(sys.modules), sys.argv, list(sys.path)
        sys.argv = [str(x) for x in args]
        sys.path.insert(0, os.path.dirname(os.path.abspath(sys.argv[0])))
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
                runpy.run_path(sys.argv[0], run_name="__main__")
        except SystemExit as e:
            code = e.code if isinstance(e.code, int) else 0 if e.code is None else 1
            if isinstance(e.code, str):
                out.write(e.code + "\n")
        finally:
            sys.argv, sys.path[:] = argv, path
            for name in set(sys.modules) - before:
                if not name.startswith("PIL"):          # (Pillow does not load twice)
                    del sys.modules[name]
        return code, out.getvalue()

    def run(args, *a, **kw):
        if isinstance(args, (list, tuple)) and len(args) > 1 and str(args[0]) == str(sys.executable) and str(args[1]).endswith(".py"):
            code, out = script(args[1:])
            return subprocess.CompletedProcess(list(args), code, stdout=(out if kw.get("text") else out.encode()) if kw.get("stdout") else None)
        if not (isinstance(args, (list, tuple)) and str(args[0]).endswith(".wasm")):
            return real(args, *a, **kw)
        # paths as absolute ones: the tool sees the same file system, from "/"
        argv = [os.path.abspath(x) if (os.path.exists(x) or os.sep in x) and not x.startswith("-") else x
                for x in map(str, args)]
        r = json.loads(gwx_wasi.run(argv[0], json.dumps(argv[1:])))
        out = r["out"] if kw.get("universal_newlines") or kw.get("text") else r["out"].encode()
        return subprocess.CompletedProcess(list(args), r["code"], stdout=out if kw.get("stdout") else None)
    return run


def lang_steps(manifest, codes):
    """The command lines for a build with extra languages: one per language (its ROM is at
    the manifest's languages.rom name), then the base build with the languages option."""
    L = manifest["languages"]
    steps = [[a.replace("{rom}", L["rom"].replace("{code}", c)) for a in L["argv"]] for c in codes]
    steps.append(list(manifest["argv"]) + [L["option"].replace("{codes}", ",".join(codes))])
    return steps


def run(root, manifest, argv=None, output=True):
    """argv: another command line than the manifest's (a language's step); output: whether
    this step must leave the manifest's output file (the last one does)."""
    argv = list(argv or manifest["argv"])
    work = os.path.join(root, manifest["cwd"])
    # Each tool has its own util.py, tables.py...: every module this run imports is dropped
    # afterwards, or the next game's `import util` would get this one.
    before = set(sys.modules)
    old_cwd, old_argv, old_path = os.getcwd(), sys.argv, list(sys.path)
    os.chdir(work)
    sys.path.insert(0, work)
    sys.argv = argv
    bridge, old_run = _wasm_bridge(), subprocess.run
    if bridge:
        subprocess.run = bridge
    try:
        try:
            runpy.run_path(argv[0], run_name="__main__")
        except SystemExit as e:
            if e.code not in (None, 0):
                raise RuntimeError(f"the extractor stopped with code {e.code}")
        if not output:
            return None
        out = os.path.join(work, manifest["output"])
        if not os.path.exists(out):
            raise RuntimeError(f"the extractor finished without writing {manifest['output']}")
        return out
    finally:
        os.chdir(old_cwd)
        subprocess.run = old_run
        sys.argv = old_argv
        sys.path[:] = old_path
        for name in set(sys.modules) - before:
            del sys.modules[name]


def run_all(root, manifest, codes=()):
    """The whole build: the base ROM's, plus the languages in `codes` when there are any
    (their ROMs already written under the manifest's languages.rom names)."""
    if not codes:
        return run(root, manifest)
    steps = lang_steps(manifest, list(codes))
    for argv in steps[:-1]:
        run(root, manifest, argv, output=False)
    return run(root, manifest, steps[-1])
