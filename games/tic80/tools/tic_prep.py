#!/usr/bin/env python3
"""Turn a TIC-80 cart into the plain .tic the console core reads.

    python3 tools/tic_prep.py CART [CART ...] --out-dir DIR
    python3 tools/tic_prep.py CART --info

CART is any of the forms TIC-80 itself opens:

- a .tic file;
- a .png cart (the cart in its "caRt" chunk, or -- older carts -- hidden
  in the picture's low bits, which needs Pillow);
- a text project (.lua, .moon, .fnl, .js, ...: the code, then the data as
  "-- <TILES>" sections), as the studio saves and as TIC-80's own demos are;
- a .tic this tool wrote before: its bytecode is written again in today's
  format (the code arrays aligned, which the core runs from the flash), the
  rest as it was -- the same file as from the cart it came from.

What comes out is a .tic the core loads without zlib, PNG or GIF -- those
are not built into it -- and with as little of the console's memory as it
can:

- Lua is compiled here (with lupa: pip install lupa) into bytecode without
  its debug information, as the console's Lua reads it (Lua 5.3, 4-byte
  size_t: to_console() re-writes the PC's). The console then needs neither
  the parser nor the source: 100 KB and more of memory a large cart. The
  code chunk keeps the header comments and the tags the engine reads
  (script, input, saveid); the bytecode goes in chunks of type 31, which
  TIC-80 itself skips: pieces of up to 64 KB, cut so that no function's
  code array crosses from one into the next; or, when one array is longer
  than a piece (Dunkman's main function, 90 KB) or the pieces would be
  more than 8, the whole bytecode in one chunk whose size has 24 bits, the
  header's fourth byte (unused by TIC-80) its high 8. The core reads the
  arrays where the flash has them. Without lupa, or with --text, the code
  stays text.
- Text code is stored uncompressed (a CHUNK_CODE_ZIP is inflated here) as
  one chunk ending in a zero byte, which the core reads in place, from the
  flash, instead of copying it.
- Bank 0 (sprites, map, sound, palette...) is written as the engine has it
  in memory after loading the cart, in two chunks of type 30: the core
  reads it in place, from the flash, instead of copying it (82 KB). A PRO
  cart's banks 1-7 are written the same way, each in a chunk of type 29
  and one of type 28 (the chunk's bank field the bank's): the core reads
  the one a cart sync()s to from the flash too, and copies it only if the
  cart writes to it.
- The deprecated GIF cover is dropped (it is only the picture the studio
  shows); everything else is copied as it was.
- A Fennel or MoonScript cart is turned into Lua first, by the language's
  own compiler (third_party/fennel/fennel.lua; third_party/moonscript with
  LuLPeg for its LPeg; run with lupa) the way TIC-80 runs it: then it is a
  Lua cart, compiled like the others, its leading comments kept with Lua's
  "--" and "script: lua", its LANG chunk Lua's.

--text writes instead a plain .tic, as TIC-80 itself reads it: the code as
text and the data chunks as they were (a CHUNK_CODE_ZIP inflated, the GIF
cover dropped) -- what tests/regress.py gives upstream's engine.

The name is the input's, with .tic.

Covers: retro-go's launcher shows a cover for each game from
/covers/<system>/<name>.img (a JPEG). The cart's own cover -- its screen,
or an old cart's GIF -- is written there, 128 pixels wide as retro-go's
gencovers.py makes them: into covers/<system> beside roms/<system> when
--out-dir is such a directory, or into --covers. Needs Pillow.

--info prints what the cart holds instead: its language, the banks it
uses and its size, and why the console may not run it (a language the core
does not have, code over 64 KB, banks other than 0).
"""
import argparse
import os
import re
import struct
import sys
import zlib

# ChunkType (src/cart.c)
CHUNK = dict(DUMMY=0, TILES=1, SPRITES=2, COVER_DEP=3, MAP=4, CODE=5, FLAGS=6, SAMPLES=9,
             WAVEFORM=10, PALETTE=12, PATTERNS_DEP=13, MUSIC=14, PATTERNS=15, CODE_ZIP=16,
             DEFAULT=17, SCREEN=18, BINARY=19, LANG=20)
CHUNK_NAME = {v: k for k, v in CHUNK.items()}
LUA_BYTECODE = 31          # not TIC-80's: the core's (third_party/tic80/src/cart.c)
BANK_IMAGE = 30            # not TIC-80's either: bank 0 as it is in memory, in two pieces
BANK_MORE_LO, BANK_MORE_HI = 29, 28   # banks 1-7 so too, the chunk's bank field the bank's
PIECE = 65532              # bytes of bytecode a chunk (a multiple of 4: each piece's start stays aligned)
BANK_SIZE = 65536

# The project format's sections (src/studio/project.c, BinarySections): tag,
# chunk, rows, bytes a row, nibbles swapped in the text. The rows lie one
# after the other in the chunk; sizes from the headers (tic.h).
SECTIONS = [
    ("TILES", "TILES", 256, 32, True),
    ("SPRITES", "SPRITES", 256, 32, True),
    ("MAP", "MAP", 136, 240, True),
    ("WAVES", "WAVEFORM", 16, 16, True),
    ("SFX", "SAMPLES", 64, 66, True),
    ("PATTERNS", "PATTERNS", 60, 192, True),
    ("TRACKS", "MUSIC", 8, 51, True),
    ("FLAGS", "FLAGS", 2, 256, True),
    ("SCREEN", "SCREEN", 136, 120, True),
    ("PALETTE", "PALETTE", 2, 48, False),
]

# Languages (src/api/*.c): id, name, the comment a project's sections use, extension
LANGS = [
    (10, "lua", "--", ".lua"), (11, "ruby", "#", ".rb"), (12, "js", "//", ".js"),
    (13, "moon", "--", ".moon"), (14, "fennel", ";;", ".fnl"), (15, "squirrel", "//", ".nut"),
    (16, "wren", "//", ".wren"), (17, "wasm", "--", ".wasmp"), (18, "janet", "#", ".janet"),
    (19, "scheme", ";;", ".scm"), (20, "python", "#", ".py"), (22, "forth", "\\", ".fth"),
]
CORE_LANGS = {"lua"}           # what the console core is built with
# Languages that compile to Lua: turned into Lua here, on the PC, so the
# console runs them as it runs a Lua cart (and with lupa, compiled)
TRANSLATED = {"fennel", "moon"}
THIRD_PARTY = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "third_party")
FENNEL_LUA = os.path.join(THIRD_PARTY, "fennel", "fennel.lua")
MOONSCRIPT_LUA = os.path.join(THIRD_PARTY, "moonscript", "moonscript.lua")
LULPEG_LUA = os.path.join(THIRD_PARTY, "lulpeg", "lulpeg.lua")
LUA_ID = 10


class CartError(Exception):
    pass


# ------------------------------------------------------------------ chunks

def read_chunks(data):
    """[(type, bank, payload)] of a .tic image"""
    out, p = [], 0
    while p + 4 <= len(data):
        b0, size, temp = data[p], struct.unpack_from("<H", data, p + 1)[0], data[p + 3]
        ctype, bank = b0 & 31, b0 >> 5
        if ctype == LUA_BYTECODE:
            size |= temp << 16              # a piece's size has 24 bits
        p += 4
        if size == 0 and ctype in (CHUNK["CODE"], CHUNK["BINARY"]):
            size = BANK_SIZE
        out.append((ctype, bank, data[p:p + size]))
        p += size
    return out


def write_chunk(ctype, bank, payload):
    n = len(payload)
    if ctype == LUA_BYTECODE:
        # the core's own chunk: 24 bits of size, the fourth byte the high 8
        if n >= 1 << 24:
            raise CartError(f"{n} bytes of bytecode")
        return bytes([ctype | (bank << 5)]) + struct.pack("<H", n & 0xFFFF) + bytes([n >> 16]) + payload
    if n > BANK_SIZE or (n == BANK_SIZE and ctype not in (CHUNK["CODE"], CHUNK["BINARY"])):
        raise CartError(f"chunk {CHUNK_NAME.get(ctype, ctype)} of {n} bytes")
    return bytes([ctype | (bank << 5)]) + struct.pack("<H", n & 0xFFFF) + b"\0" + payload


def trim(b):
    return b.rstrip(b"\0")


# ---------------------------------------------------------------- readers

def from_png(data):
    """the raw .tic inside a PNG cart"""
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise CartError("not a PNG")
    p = 8
    while p + 8 <= len(data):
        n, kind = struct.unpack_from(">I4s", data, p)
        if kind == b"caRt":
            return zlib.decompress(data[p + 8:p + 8 + n])
        p += 12 + n
    # the older carts: in the low bits of the picture's bytes (src/ext/png.c)
    try:
        from PIL import Image
    except ImportError:
        raise CartError("the cart is hidden in the picture's pixels: that needs Pillow (pip install pillow)")
    import io
    px = Image.open(io.BytesIO(data)).convert("RGBA").tobytes()

    def bits(src, start_bit, count):
        v = 0
        for i in range(count):
            v |= ((src[(start_bit + i) >> 3] >> ((start_bit + i) & 7)) & 1) << i
        return v
    header = bytearray(4)
    for i in range(8):                       # 8 pixel bytes, 4 bits each
        nib = px[i] & 15
        header[i >> 1] |= nib << (4 * (i & 1))
    nbits, size = header[0], header[1] | header[2] << 8 | header[3] << 16
    if not (1 <= nbits <= 8) or size <= 0:
        raise CartError("a PNG with no cart in it")
    out = bytearray(size)
    for i in range((size * 8 + nbits - 1) // nbits):
        v = px[8 + i] & ((1 << nbits) - 1)
        for k in range(nbits):
            bit = i * nbits + k
            if bit >= size * 8:
                break
            if v >> k & 1:
                out[bit >> 3] |= 1 << (bit & 7)
    return zlib.decompress(bytes(out))


def from_project(text, ext):
    """chunks of a text project, as tic_project_load reads it"""
    lang = next((l for l in LANGS if l[3] == ext), None)
    if not lang:
        raise CartError(f"no TIC-80 language has projects ending {ext}")
    comment = lang[2]
    text = text.replace("\r", "")
    tags = [s[0] for s in SECTIONS] + ["LANG"]
    first = text.split("\n", 1)[0]
    code_only_data = any(first.startswith(f"{comment} <{t}") for t in tags)
    m = text.find(f"\n{comment} <")
    code = "" if code_only_data else (text[:m] if m >= 0 else text.rstrip("\n"))
    chunks = []
    for tag, chunk, rows, size, flip in SECTIONS:
        for bank in range(8):
            t = tag + (str(bank) if bank else "")
            sec = re.search(rf"^{re.escape(comment)} <{t}>\n(.*?)^{re.escape(comment)} </{t}>", text, re.S | re.M)
            if not sec:
                continue
            buf = bytearray(rows * size)
            for line in sec.group(1).split("\n"):
                mm = re.match(rf"{re.escape(comment)} (\d\d\d):([0-9a-fA-F]+)", line)
                if not mm:
                    continue
                row, hexs = int(mm.group(1)), mm.group(2)[:size * 2]
                if row >= rows:
                    continue
                for i in range(len(hexs) // 2):
                    pair = hexs[2 * i:2 * i + 2]
                    if flip:
                        pair = pair[::-1]
                    buf[row * size + i] = int(pair, 16)
            chunks.append((CHUNK[chunk], bank, trim(bytes(buf)) if chunk != "PALETTE" else bytes(buf)))
    lang_sec = re.search(rf"^{re.escape(comment)} <LANG>\n{re.escape(comment)} 000:([0-9a-fA-F]{{2}})", text, re.M)
    if lang_sec:
        chunks.append((CHUNK["LANG"], 0, bytes([int(lang_sec.group(1), 16)])))
    else:
        chunks.append((CHUNK["LANG"], 0, bytes([lang[0]])))
    code_b = code.encode("utf-8")
    return chunks, code_b


# ------------------------------------------------------------ bank image

# tic_bank (tic.h): where each chunk's data goes, its size; the image's size
# and where it is split (where sfx starts: no section straddles the pieces)
BANK_FIELDS = {
    CHUNK["SCREEN"]: (0, 16320), CHUNK["TILES"]: (16320, 8192), CHUNK["SPRITES"]: (24512, 8192),
    CHUNK["MAP"]: (32704, 32640), CHUNK["WAVEFORM"]: (65344, 256), CHUNK["SAMPLES"]: (65600, 4224),
    CHUNK["PATTERNS"]: (69824, 11520), CHUNK["MUSIC"]: (81344, 408), CHUNK["FLAGS"]: (81752, 512),
    CHUNK["PALETTE"]: (82264, 96),
}
BANK_BYTES, BANK_SPLIT = 82360, 65344
BANK_DATA = set(BANK_FIELDS) | {CHUNK["DEFAULT"], CHUNK["PATTERNS_DEP"], CHUNK["COVER_DEP"]}
# cart.c's defaults: Sweetie16 for CHUNK_DEFAULT, its waveforms, and DB16 for
# an ancient cart without a palette
SWEETIE16 = bytes.fromhex("1a1c2c5d275db13e53ef7d57ffcd75a7f07038b76425717929366f3b5dc941a6f673eff7f4f4f494b0c2566c86333c57")
WAVEFORMS = bytes.fromhex("00000000ffffffff00000000ffffffff1032547698badcfeefcdab89674523011032547698badcfe1032547698badcfe")
DB16 = bytes.fromhex("140c1c44243430346d4e4a4e854c30346524d04648757161597dced27d2c8595a16daa2cd2aa996dc2cadad45edeeed6")


def convert_old_patterns(b):
    """cart.c's CHUNK_PATTERNS_DEP: a row with a note and no command gets its
    old volume as a volume command. tic_track_row, little-endian: byte 0 note
    (bits 0-3) and param1 (4-7); byte 1 param2 (0-3) and command (4-6)."""
    for k in range(69824, 69824 + 11520, 3):
        note, param1, command = b[k] & 15, b[k] >> 4, (b[k + 1] >> 4) & 7
        if note >= 4 and command == 0:           # NoteStart, tic_music_cmd_empty
            v = 15 - param1                        # MAX_VOLUME - param1
            b[k] = note | v << 4
            b[k + 1] = (b[k + 1] & 0x80) | 1 << 4 | v   # sfxhi kept, tic_music_cmd_volume
    return b


def bank_image(chunks, which=0):
    """a bank (0 unless said) as tic_cart_load leaves it in memory
    (src/cart.c, with BUILD_DEPRECATED; only bank 0 gets the DB16 palette of
    a cart without one); bank 0 checked against the engine byte for byte
    (build/ticrun --dump-bank)"""
    b = bytearray(BANK_BYTES)

    def put(ctype, payload):
        off, size = BANK_FIELDS[ctype]
        n = min(size, len(payload))
        b[off:off + n] = payload[:n]

    for ctype, bank, payload in chunks:          # palettes first, as cart.c
        if bank != which:
            continue
        if ctype == CHUNK["PALETTE"]:
            put(ctype, payload)
        elif ctype == CHUNK["DEFAULT"]:
            b[82264:82264 + len(SWEETIE16)] = SWEETIE16
            b[65344:65344 + len(WAVEFORMS)] = WAVEFORMS
    if which == 0 and not any(b[82264:82312]):
        b[82264:82264 + len(DB16)] = DB16
    for ctype, bank, payload in chunks:
        if bank != which:
            continue
        if ctype == CHUNK["PATTERNS_DEP"]:
            put(CHUNK["PATTERNS"], payload)
            convert_old_patterns(b)
        elif ctype in BANK_FIELDS and ctype != CHUNK["PALETTE"]:
            put(ctype, payload)
    return bytes(b)


# ------------------------------------------------------------------ covers

COVER_W = 128              # as retro-go's tools/gencovers.py makes them (at most 186x100)


def cover_picture(chunks):
    """the cart's cover as a 240x136 RGB picture (Pillow), or None: its screen
    (bank 0's SCREEN, 4 bits a pixel in its palette), else the GIF cover of
    an old cart"""
    from PIL import Image
    b = bank_image(chunks)
    if b and any(b[0:16320]):
        pal = b[82264:82312]
        im = Image.new("RGB", (240, 136))
        px = im.load()
        for i in range(240 * 136):
            c = (b[i >> 1] >> (4 * (i & 1))) & 15          # tic_tool_peek4: low nibble first
            px[i % 240, i // 240] = (pal[3 * c], pal[3 * c + 1], pal[3 * c + 2])
        return im
    gif = next((p for t, bk, p in chunks if t == CHUNK["COVER_DEP"] and not bk), None)
    if gif:
        import io
        try:
            return Image.open(io.BytesIO(gif)).convert("RGB")
        except OSError:
            return None
    return None


def write_cover(chunks, path):
    """retro-go's cover: a JPEG thumbnail named .img (its CoverFlow); False
    when the cart has no cover"""
    im = cover_picture(chunks)
    if im is None:
        return False
    from PIL import Image
    h = round(im.size[1] * COVER_W / im.size[0])
    im = im.resize((COVER_W, h), Image.Resampling.LANCZOS)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, format="JPEG", optimize=True, quality=85)
    return True


def covers_dir_for(out_dir):
    """.../roms/<system> -> .../covers/<system>, as the card is laid out"""
    parts = os.path.normpath(os.path.abspath(out_dir)).split(os.sep)
    if len(parts) >= 2 and parts[-2] == "roms":
        return os.sep.join(parts[:-2] + ["covers", parts[-1]])
    return None


# --------------------------------------------------------------- bytecode

LUA_HEADER = b"\x1bLua\x53\x00\x19\x93\r\n\x1a\n"


def lua_bytecode(code):
    """the cart's Lua compiled with its debug information stripped, in the
    console's format (Lua 5.3, size_t of 4 bytes), or None without lupa"""
    try:
        from lupa import lua53
    except ImportError:
        return None
    rt = lua53.LuaRuntime(encoding=None)
    compile_ = rt.eval(b"function(src) local f, e = load(src, '=cart') "
                       b"if not f then return false, e end return string.dump(f, true), false end")
    bc, err = compile_(code)
    if not bc:
        raise CartError(f"the code does not compile: {err.decode('utf-8', 'replace') if err else '?'}")
    return to_console(bytes(bc))


def to_console(bc):
    """a Lua 5.3 binary chunk re-written for the console: 4-byte size_t (the
    header's sizeof(size_t) and the long strings' lengths), and format 1:
    0-3 zeros before each function's code, so that it starts at a multiple
    of 4 from the chunk's start -- the core then runs the code where the
    flash has it instead of copying it into its heap (LUA_CODE_IN_PLACE,
    third_party/lua/lundump.c)"""
    if bc[:5] + bc[6:len(LUA_HEADER)] != LUA_HEADER[:5] + LUA_HEADER[6:] or bc[5] not in (0, 1):
        raise CartError("not Lua 5.3 bytecode")
    aligned_in = bc[5] == 1                      # (a cart prepared here before, in this format)
    p = len(LUA_HEADER)
    sint, ssize, sins, sinteger, snum = bc[p:p + 5]
    if (sint, sins, sinteger, snum) != (4, 4, 8, 8):
        raise CartError("Lua bytecode of another build")
    out = bytearray(bc[:p]) + bytes([sint, 4, sins, sinteger, snum])
    out[5] = 1                                   # LUAC_FORMAT 1: the code arrays aligned
    p += 5
    out += bc[p:p + 16]                          # LUAC_INT, LUAC_NUM
    p += 16

    arrays = []                                  # (offset, bytes) of each code array

    def take(n):
        nonlocal p
        b = bc[p:p + n]
        p += n
        return b

    def copy(n):
        out.extend(take(n))

    def int_():
        b = take(4)
        out.extend(b)
        return struct.unpack("<i", b)[0]

    def string():
        n = take(1)[0]
        if n == 0xFF:
            n = struct.unpack("<Q" if ssize == 8 else "<I", take(ssize))[0]
            if n >= 1 << 32:
                raise CartError("a string over 4 GB")
            out.append(0xFF)
            out.extend(struct.pack("<I", n))
        else:
            out.append(n)
        if n:
            copy(n - 1)

    def function():
        string()                                 # source
        copy(4 + 4 + 3)                          # lines, params, vararg, stack
        n = int_()                               # code, at a multiple of 4
        if aligned_in:
            take(-p & 3)
        out.extend(b"\0" * (-len(out) & 3))
        arrays.append((len(out), 4 * n))
        copy(4 * n)
        for _ in range(int_()):                  # constants
            t = take(1)[0]
            out.append(t)
            if t == 1:
                copy(1)
            elif t in (3, 19):
                copy(8)
            elif t in (4, 20):
                string()
            elif t != 0:
                raise CartError(f"a constant of type {t}")
        copy(2 * int_())                         # upvalues
        for _ in range(int_()):                  # nested functions
            function()
        copy(4 * int_())                         # lineinfo
        for _ in range(int_()):                  # local names
            string()
            copy(8)
        for _ in range(int_()):                  # upvalue names
            string()

    copy(1)                                      # sizeupvalues of the main closure
    function()
    if p != len(bc):
        raise CartError("trailing bytes after the bytecode")
    return Bytecode(bytes(out), arrays)


class Bytecode(bytes):
    """the console's bytecode, and where its code arrays are in it"""
    def __new__(cls, data, arrays):
        b = super().__new__(cls, data)
        b.arrays = arrays
        return b


def pieces_of(bytecode):
    """the bytecode cut into the chunks' pieces (at most PIECE bytes each):
    a piece ends early, at a multiple of 4, before a code array that would
    cross into the next one, so that each array of PIECE bytes or less lies
    whole in one piece and the core can use it where the flash has it. An
    array longer than a piece, or more than 8 pieces that way: the whole
    bytecode in one piece (a chunk of 24-bit size), every array in place"""
    data = bytes(bytecode)
    arrays = sorted(getattr(bytecode, "arrays", []))
    if any(n > PIECE for _, n in arrays):
        return [data]
    cuts, start = [0], 0
    for off, n in arrays:
        if n == 0:
            continue
        while off >= start + PIECE:
            start += PIECE
            cuts.append(start)
        if off + n > start + PIECE and off > start:
            start = off
            cuts.append(start)
    while start + PIECE < len(data):
        start += PIECE
        cuts.append(start)
    cuts.append(len(data))
    out = [data[a:b] for a, b in zip(cuts, cuts[1:]) if b > a]
    return out if len(out) <= 8 else [data]


# --------------------------------------------------------------- the cart

def load(path):
    """(chunks without code, the code bytes) of any cart form"""
    with open(path, "rb") as f:
        data = f.read()
    ext = os.path.splitext(path)[1].lower()
    if ext == ".png":
        data = from_png(data)
        ext = ".tic"
    if ext != ".tic":
        return from_project(data.decode("utf-8", "replace"), ext)
    chunks, code_banks, zipped = [], {}, None
    for ctype, bank, payload in read_chunks(data):
        if ctype == CHUNK["CODE"]:
            code_banks[bank] = payload
        elif ctype == CHUNK["CODE_ZIP"]:
            zipped = zlib.decompress(payload)
        else:
            chunks.append((ctype, bank, payload))   # (the GIF cover too: the cover thumbnail's)
    if zipped is not None:
        code = zipped
    else:   # banks joined last first, as cart.c does (RFOR)
        code = b"".join(code_banks[b] for b in sorted(code_banks, reverse=True))
    return chunks, code.split(b"\0", 1)[0]


def language(chunks, code):
    for ctype, bank, payload in chunks:
        if ctype == CHUNK["LANG"] and payload and payload[0]:
            for l in LANGS:
                if l[0] == payload[0]:
                    return l[1]
    text = code[:4096].decode("utf-8", "replace")
    for l in LANGS:
        if re.search(rf"^\s*{re.escape(l[2])}\s*script:\s*{l[1]}\b", text, re.M):
            return l[1]
    return "lua"


def problems(chunks, code):
    out = []
    lang = language(chunks, code)
    if lang not in CORE_LANGS and lang not in TRANSLATED:
        out.append(f"written in {lang}: the core runs {', '.join(sorted(CORE_LANGS))}, "
                   f"and {', '.join(sorted(TRANSLATED))} turned into Lua")
    if len(code) > BANK_SIZE:
        out.append(f"{len(code)} bytes of code: over one 64 KB bank (a PRO cart): it fits only compiled (lupa)")
    banks = sorted({b for t, b, p in chunks if b and t in BANK_DATA})
    if banks:
        out.append(f"data in bank{'s' if len(banks) > 1 else ''} {', '.join(map(str, banks))} (a PRO cart): "
                   "kept only as tic_prep.py writes it, read from the flash (with --text the core keeps bank 0)")
    if any(t == CHUNK["BINARY"] for t, b, p in chunks):
        out.append("a WASM binary: the core has no WASM")
    inp = metatag(code, "input", comment_of(lang))
    if inp in (b"mouse", b"keyboard"):
        out.append(f"played with the {inp.decode()} (-- input: {inp.decode()}): the console has only buttons")
    return lang, out


def comment_of(lang):
    return next((l[2] for l in LANGS if l[1] == lang), "--")


def fennel_to_lua(code):
    """a Fennel cart's code as Lua, compiled by Fennel's own compiler the way
    TIC-80 runs it (src/api/fennel.c: fennel.eval with allowedGlobals false;
    a strict cart's checks only add errors, not code)"""
    try:
        from lupa import lua53
    except ImportError:
        raise CartError("a Fennel cart is turned into Lua with lupa (pip install lupa)")
    rt = lua53.LuaRuntime(encoding=None)
    with open(FENNEL_LUA, "rb") as f:
        fennel = rt.execute(f.read())
    rt.globals().package.loaded[b"fennel"] = fennel
    compile_ = rt.eval(b"function(fennel, src) "
                       b"local ok, out = pcall(fennel.compileString, src, "
                       b"{allowedGlobals = false, filename = 'game.fnl'}) "
                       b"if ok then return out, false end return false, tostring(out) end")
    lua, err = compile_(fennel, code)
    if not lua:
        raise CartError(f"the Fennel code does not compile: {err.decode('utf-8', 'replace') if err else '?'}")
    return bytes(lua)


def moon_to_lua(code):
    """a MoonScript cart's code as Lua, compiled by MoonScript's own compiler
    (the one TIC-80 builds in: src/api/moonscript.c loads it with
    moonscript.base.loadstring); its LPeg is LuLPeg, LPeg in pure Lua, as
    lupa cannot load LPeg's C"""
    try:
        from lupa import lua53
    except ImportError:
        raise CartError("a MoonScript cart is turned into Lua with lupa (pip install lupa)")
    rt = lua53.LuaRuntime(encoding=None)
    with open(LULPEG_LUA, "rb") as f:
        lulpeg = f.read()
    with open(MOONSCRIPT_LUA, "rb") as f:
        moon = f.read()
    compile_ = rt.eval(b"function(lulpeg, moon, src) "
                       b"package.preload['lpeg'] = function() return load(lulpeg, '=lulpeg')() end "
                       b"assert(load(moon, '=moonscript'))() "
                       b"local code, err = require('moonscript.base').to_lua(src) "
                       b"return code or false, err end")
    lua, err = compile_(lulpeg, moon, code)
    if not lua:
        raise CartError(f"the MoonScript code does not compile: {bytes(err).decode('utf-8', 'replace') if err else '?'}")
    return bytes(lua)


def to_lua(chunks, code, lang):
    """(chunks, code) of a cart in a language that compiles to Lua, as a Lua
    cart: the code compiled, after its leading comment lines (title, author,
    tags) with Lua's comment and "script: lua"; the LANG chunk, Lua's"""
    comment = comment_of(lang).encode()
    head = []
    for line in code.split(b"\n"):
        if not line.startswith(comment):
            break
        body = line[len(comment):]
        if re.match(rb"\s*script\s*:", body):
            continue
        head.append(b"--" + body)
    head.append(b"-- script: lua")
    lua = {"fennel": fennel_to_lua, "moon": moon_to_lua}[lang](code)
    chunks = [(t, b, p) for t, b, p in chunks if t != CHUNK["LANG"]] + [(CHUNK["LANG"], 0, bytes([LUA_ID]))]
    return chunks, b"\n".join(head) + b"\n" + lua


def metatag(code, tag, comment):
    """tic_tool_metatag (src/tools.c): the value after the first "-- tag:"
    (or "tag:") in the code, to its line's end, trimmed"""
    key = (f"{comment} {tag}:" if comment else f"{tag}:").encode()
    i = code.find(key)
    if i < 0:
        return None
    start = i + len(key)
    end = code.find(b"\n", start)
    if end < 0:
        return None
    return code[start:end].strip()[:127]


def header_of(code):
    """the code's first comment lines (title, author...) and every tag the
    engine reads from the code (script, input, saveid), as the engine would
    find them in the full code: what stays of the text beside the bytecode"""
    lines = []
    for line in code.split(b"\n"):
        if not line.startswith(b"--"):
            break
        lines.append(line)
    text = b"\n".join(lines) + b"\n"
    for tag, comment in (("script", "--"), ("input", "--"), ("saveid", None)):
        v = metatag(code, tag, comment)
        if v is not None and metatag(text, tag, comment) != v:
            text += b"-- " + tag.encode() + b": " + v + b"\n"
    return text


def save(chunks, code, path, bytecode=None, plain=False):
    out = bytearray()
    chunks = [(t, b, p) for t, b, p in chunks if t != CHUNK["COVER_DEP"]]   # only the studio shows it
    prepared = any(t in (BANK_IMAGE, BANK_MORE_LO, BANK_MORE_HI) for t, b, p in chunks)
    if prepared and plain:
        raise CartError("prepared here before: --text needs the cart as TIC-80 wrote it")
    # (a cart prepared here before keeps its banks' images as they are)
    image = None if plain or prepared else bank_image(chunks)
    if image:
        # bank 0 as the engine has it in memory, read in place from the flash
        # (the core's TIC_CART_BANK_EXTERNAL): its data chunks are not needed,
        # nor other banks', which the core skips
        more = sorted({b for t, b, p in chunks if b and t in BANK_DATA})
        out += write_chunk(BANK_IMAGE, 0, image[:BANK_SPLIT])
        out += write_chunk(BANK_IMAGE, 1, image[BANK_SPLIT:])
        # a PRO cart's other banks the same way, each read in place when the
        # cart sync()s to it
        for b in more:
            other = bank_image(chunks, b)
            out += write_chunk(BANK_MORE_LO, b, other[:BANK_SPLIT])
            out += write_chunk(BANK_MORE_HI, b, other[BANK_SPLIT:])
        chunks = [(t, b, p) for t, b, p in chunks if t not in BANK_DATA]
    for ctype, bank, payload in chunks:
        out += write_chunk(ctype, bank, payload)
    if bytecode:
        # the header comments as the code, the bytecode in pieces after it
        pieces = pieces_of(bytecode)
        if len(pieces) > 8:
            raise CartError(f"{len(bytecode)} bytes of bytecode: more than 8 chunks")
        head = header_of(code) + b"\0"
        # zeros after the header's end so that the bytecode's first piece
        # starts at a multiple of 4 in the file (the flash maps it aligned)
        head += b"\0" * (-(len(out) + 4 + len(head) + 4) & 3)
        out += write_chunk(CHUNK["CODE"], 0, head)
        for k, piece in enumerate(pieces):
            out += write_chunk(LUA_BYTECODE, k, piece)
        with open(path, "wb") as f:
            f.write(out)
        return len(out)
    if len(code) >= BANK_SIZE:
        raise CartError(f"{len(code)} bytes of code: more than the 64 KB the core reads")
    if code:
        # ended by its string's end, inside the chunk: the core then reads the
        # code where the flash has it instead of copying it into RAM (TIC-80
        # itself reads the same chunk, its last byte a zero, as before)
        out += write_chunk(CHUNK["CODE"], 0, code + b"\0")
    with open(path, "wb") as f:
        f.write(out)
    return len(out)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("carts", nargs="+")
    ap.add_argument("--out-dir", help="where the .tic files go")
    ap.add_argument("--info", action="store_true", help="only say what each cart holds")
    ap.add_argument("--covers", help="where the launcher's covers go (default: covers/<system> beside "
                                     "roms/<system> when --out-dir is that)")
    ap.add_argument("--no-covers", action="store_true", help="no covers")
    ap.add_argument("--text", action="store_true",
                    help="a plain .tic, as TIC-80 itself reads it: the code as text, the data chunks as they "
                         "were (the core runs it, with more of the console's memory)")
    a = ap.parse_args()
    if not a.info and not a.out_dir:
        ap.error("--out-dir or --info")
    bad = 0
    warned_lupa = False
    covers = None
    if a.out_dir and not a.no_covers:
        covers = a.covers or covers_dir_for(a.out_dir)
        try:
            import PIL  # noqa: F401
        except ImportError:
            if covers:
                print("  ! no Pillow (pip install pillow): no covers", file=sys.stderr)
            covers = None
    for path in a.carts:
        try:
            chunks, code = load(path)
            lang, why = problems(chunks, code)
            if a.info:
                kinds = sorted({CHUNK_NAME.get(t, str(t)) for t, b, p in chunks})
                print(f"{path}: {lang}, {len(code)} B of code, {', '.join(kinds)}")
                for w in why:
                    print(f"  ! {w}")
                continue
            os.makedirs(a.out_dir, exist_ok=True)
            out = os.path.join(a.out_dir, os.path.splitext(os.path.basename(path))[0] + ".tic")
            source_lang = lang
            pieces = sorted((b, p) for t, b, p in chunks if t == LUA_BYTECODE)
            if pieces and not a.text:
                # a cart prepared here before: its bytecode written again in
                # today's format (the code arrays aligned, the pieces cut at them)
                chunks = [(t, b, p) for t, b, p in chunks if t != LUA_BYTECODE]
                bc = to_console(b"".join(p for b, p in pieces))
                n = save(chunks, code, out, bc)
                print(f"{out}: {n} B (lua, prepared before: its bytecode in today's format)")
                continue
            if lang in TRANSLATED:
                chunks, code = to_lua(chunks, code, lang)
                lang = "lua"
            bc = None
            if lang == "lua" and not a.text:
                bc = lua_bytecode(code)
                if bc is None and not warned_lupa:
                    print("  ! no lupa (pip install lupa): the code stays as text, which needs more of the "
                          "console's memory", file=sys.stderr)
                    warned_lupa = True
                # a cart over 64 KB of code (a PRO cart) still fits as bytecode
                why = [w for w in why if not (bc and "bytes of code" in w)]
            if not a.text:
                why = [w for w in why if "(a PRO cart): kept" not in w]   # its banks are kept
            n = save(chunks, code, out, bc, plain=a.text)
            print(f"{out}: {n} B ({source_lang}{' as Lua' if source_lang != lang else ''}"
                  f"{', compiled' if bc else ''})")
            if covers:
                cover = os.path.join(covers, os.path.splitext(os.path.basename(out))[0] + ".img")
                if not write_cover(chunks, cover):
                    print("  (no cover: the cart has neither a screen nor a cover image)")
            for w in why:
                print(f"  ! {w}")
        except (CartError, OSError, zlib.error, ValueError) as e:
            print(f"{path}: {e}", file=sys.stderr)
            bad += 1
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
