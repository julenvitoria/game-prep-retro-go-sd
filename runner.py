"""Runs one game's extractor as its Makefile would: from inside its folder, with its argv.

Shared by the page (worker.js loads it into Pyodide) and by tools/run_local.py, so a local
run exercises exactly what the browser does. The game's files and the ROM are already in
place under `root` (a folder in Pyodide's in-memory file system, or a temporary one).
"""
import os
import runpy
import sys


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
