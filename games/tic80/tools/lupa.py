"""The page's `lupa`: the LuaRuntime calls TIC-80's cart tool (tic80-retro-go-sd's
tools/tic_prep.py) makes, over Lua 5.3.6 built for WebAssembly (lua.wasm, tools/lua/build.py).

Pyodide has no lupa, which embeds Lua in Python. This module sits beside tic_prep.py in the
page (games/tic80/tools/, from tools/vendor.py) and takes its place, for what tic_prep.py
uses --

    from lupa import lua53
    rt = lua53.LuaRuntime(encoding=None)
    mod = rt.execute(lua_source)                    # run a chunk, keep what it returns
    rt.globals().package.loaded[b"name"] = mod      # set a field through globals()
    f = rt.eval(b"function(a, b) ... end")          # a Lua value
    x, err = f(b"bytes", mod)                       # call it: strings, booleans, nil back

-- by keeping the calls as Lua statements and playing them all in one run of lua.wasm when a
function is called: the values a call passes in and gets back go through files. Lua values
stay in Lua (a Python-side value is only a name for one); what comes back to Python is
strings (bytes, with encoding=None), booleans, numbers and nil, which is what tic_prep.py
uses (a table or function comes back as a stand-in that only says what it was). The program runs through runner.py's bridge: subprocess.run of a .wasm goes to
the page.
"""
import os
import struct
import subprocess

__version__ = "2.0 (page: Lua 5.3.6 in WebAssembly)"

_WASM = os.path.join(os.path.dirname(os.path.abspath(__file__)), "lua.wasm")
_n = 0


class LuaError(Exception):
    pass


class LuaSyntaxError(LuaError):
    pass


def _tmp(ext):
    """a name no file has yet (the page returns only the files a program made or wrote)"""
    global _n
    while True:
        _n += 1
        p = f"/tmp/lupa-{os.getpid()}-{_n}{ext}"
        if not os.path.exists(p):
            return p


class _Ref:
    """a Lua value, by the Lua expression that reaches it"""

    def __init__(self, rt, expr):
        object.__setattr__(self, "_rt", rt)
        object.__setattr__(self, "_expr", expr)

    def __getattr__(self, name):
        if name.startswith("__"):
            raise AttributeError(name)
        return _Ref(self._rt, f"{self._expr}[{self._rt._lit(name)}]")

    def __getitem__(self, key):
        return _Ref(self._rt, f"{self._expr}[{self._rt._lit(key)}]")

    def __setitem__(self, key, value):
        self._rt._stmts.append(f"{self._expr}[{self._rt._lit(key)}] = {self._rt._lit(value)}")

    def __setattr__(self, name, value):
        self[name] = value

    def __call__(self, *args):
        return self._rt._call(self._expr, args)


class _Gone:
    """a table, function... a call gave back: only that it was one (the run that made it has
    ended). tic_prep.py gets one as MoonScript's second result, its line map, and drops it."""

    def __init__(self, kind):
        self.kind = kind

    def __repr__(self):
        return f"<Lua {self.kind} (not kept by the page's lupa)>"

    def __getattr__(self, name):
        raise LuaError(f"the page's lupa does not keep a Lua {self.kind} a call gives back")


class LuaRuntime:
    def __init__(self, encoding="UTF-8", source_encoding=None, **kw):
        self._encoding = encoding
        self._stmts = []
        self._files = []          # the values passed in, each a file (arg[k] in the script)
        self._values = 0

    # -- what goes into the script
    def _file(self, data):
        p = _tmp(".bin")
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "wb") as f:
            f.write(data)
        self._files.append(p)
        return f"RD(arg[{len(self._files) + 1}])"       # (arg[1]: where the results go)

    def _lit(self, v):
        if isinstance(v, _Ref):
            return v._expr
        if v is None:
            return "nil"
        if isinstance(v, bool):
            return "true" if v else "false"
        if isinstance(v, int):
            return str(v)
        if isinstance(v, float):
            return repr(v) if v == v and abs(v) != float("inf") else ("(0/0)" if v != v else ("math.huge" if v > 0 else "-math.huge"))
        if isinstance(v, str):
            v = v.encode(self._encoding or "utf-8")
        if isinstance(v, (bytes, bytearray, memoryview)):
            v = bytes(v)
            if len(v) < 200 and all(32 <= c < 127 and c not in b"\\\"" for c in v):
                return '"' + v.decode() + '"'
            return self._file(v)
        raise TypeError(f"the page's lupa cannot pass a {type(v).__name__} to Lua")

    def _value(self, how):
        self._values += 1
        self._stmts.append(f"V[{self._values}] = {how}")
        return _Ref(self, f"V[{self._values}]")

    def _code(self, code, name):
        if isinstance(code, str):
            code = code.encode(self._encoding or "utf-8")
        return f"assert(load({self._file(bytes(code))}, {self._lit(name)}))"

    # -- lupa's calls
    def execute(self, code, *args):
        return self._value(f"{self._code(code, '=execute')}({', '.join(map(self._lit, args))})")

    def eval(self, expr, *args):
        if isinstance(expr, str):
            expr = expr.encode(self._encoding or "utf-8")
        return self._value(f"{self._code(b'return ' + bytes(expr), '=eval')}({', '.join(map(self._lit, args))})")

    def globals(self):
        return _Ref(self, "_G")

    def _call(self, expr, args):
        call = f"{expr}({', '.join(self._lit(a) for a in args)})"
        out = _tmp(".out")
        script = _tmp(".lua")
        with open(script, "w") as f:
            f.write(PRELUDE)
            f.write("\n".join(self._stmts) + "\n")
            f.write(f"WR(arg[1], table.pack({call}))\n")
        try:
            r = subprocess.run([_WASM, script, out, *self._files], stdout=subprocess.PIPE,
                               stderr=subprocess.STDOUT, text=True)
            if r.returncode != 0:
                msg = (r.stdout or "").strip() or f"lua.wasm: exit {r.returncode}"
                raise (LuaSyntaxError if "syntax error" in msg or "near" in msg else LuaError)(msg)
            with open(out, "rb") as f:
                data = f.read()
        finally:
            for p in (script, out):
                if os.path.exists(p):
                    os.remove(p)
        vals, p = [], 0
        while p < len(data):
            kind, n = data[p:p + 1], struct.unpack_from("<I", data, p + 1)[0]
            body = data[p + 5:p + 5 + n]
            p += 5 + n
            if kind == b"s":
                vals.append(body if self._encoding is None else body.decode(self._encoding))
            elif kind == b"b":
                vals.append(body == b"1")
            elif kind == b"i":
                vals.append(int(body))
            elif kind == b"d":
                vals.append(float(body))
            elif kind == b"n":
                vals.append(None)
            else:
                vals.append(_Gone(body.decode()))
        if not vals:
            return None
        return vals[0] if len(vals) == 1 else tuple(vals)


# the script's helpers: RD reads a value passed in, WR writes the results (type, length, bytes)
PRELUDE = r"""
local function RD(p) local f = assert(io.open(p, "rb")) local s = f:read("a") f:close() return s end
local function WR(p, r)
  local f = assert(io.open(p, "wb"))
  for i = 1, r.n do
    local v, t, k = r[i], type(r[i])
    if t == "string" then k = "s"
    elseif t == "boolean" then k, v = "b", v and "1" or "0"
    elseif t == "nil" then k, v = "n", ""
    elseif math.type(v) == "integer" then k, v = "i", tostring(v)
    elseif t == "number" then k, v = "d", string.format("%.17g", v)
    else k, v = "?", t end
    f:write(k, string.pack("<I4", #v), v)
  end
  f:close()
end
V = {}
"""


class _Lua53:
    LuaRuntime = LuaRuntime
    LuaError = LuaError
    LuaSyntaxError = LuaSyntaxError
    LUA_VERSION = (5, 3)


lua53 = _Lua53()
