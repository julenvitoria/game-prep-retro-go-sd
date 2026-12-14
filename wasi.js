/* A minimal WASI (preview 1) for running a command-line tool compiled to wasm32-wasi, such
 * as whd_gen, inside a worker: its files live in memory, under one preopened folder "/".
 *
 *   runWasi(module, args, files) -> {code, files}
 *     module  a WebAssembly.Module (wasm32-wasi, exports _start and memory)
 *     args    argv, without the program name
 *     files   {"name": Uint8Array} the tool can open; files it writes come back in .files
 *             (new ones, and given ones it wrote to)
 *     opts    {stdout(text), stderr(text)}: line callbacks (optional)
 *
 * Only what such a tool needs: args, a flat in-memory folder, read / pread / write / seek /
 * tell / stat and truncate (of an open file) / sync / close, the clock, stdout and stderr.
 * Anything else answers ENOSYS.
 */
(function (root) {
  "use strict";
  const E = { SUCCESS: 0, BADF: 8, EXIST: 20, INVAL: 28, NOENT: 44, NOSYS: 52, NOTDIR: 54 };
  const FT = { CHAR: 2, DIR: 3, FILE: 4 };
  const O = { CREAT: 1, DIRECTORY: 2, EXCL: 4, TRUNC: 8 };
  const ALL_RIGHTS = 0x1fffffffn;

  class Exit { constructor(code) { this.code = code; } }

  function runWasi(module, args, files, opts = {}) {
    const enc = new TextEncoder(), dec = new TextDecoder();
    // the folder: name -> {data, size}
    const fsys = new Map();
    for (const [name, data] of Object.entries(files)) fsys.set(name, { data: new Uint8Array(data), size: data.length });
    const fds = new Map();          // fd -> {file, pos} | {dir: true}
    fds.set(3, { dir: true });       // the preopened "/"
    let nextFd = 4;
    const lines = { 1: "", 2: "" };
    const sink = { 1: opts.stdout || (() => {}), 2: opts.stderr || (() => {}) };
    const argv = ["tool", ...args].map((a) => enc.encode(a + "\0"));

    let mem;
    const view = () => new DataView(mem.buffer);
    const bytes = () => new Uint8Array(mem.buffer);
    const name = (ptr, len) => dec.decode(bytes().subarray(ptr, ptr + len)).replace(/^\/+/, "").replace(/^\.\//, "");

    function grow(f, need) {
      if (need <= f.data.length) return;
      const d = new Uint8Array(Math.max(need, f.data.length * 2, 4096));
      d.set(f.data.subarray(0, f.size));
      f.data = d;
    }
    function emit(fd, chunk) {
      lines[fd] += dec.decode(chunk, { stream: true });
      const parts = lines[fd].split("\n");
      lines[fd] = parts.pop();
      for (const p of parts) sink[fd](p);
    }
    function iovs(ptr, n) {
      const v = view(), out = [];
      for (let i = 0; i < n; i++) out.push([v.getUint32(ptr + i * 8, true), v.getUint32(ptr + i * 8 + 4, true)]);
      return out;
    }

    const wasi = {
      args_sizes_get(argc, bufsize) {
        view().setUint32(argc, argv.length, true);
        view().setUint32(bufsize, argv.reduce((n, a) => n + a.length, 0), true);
        return E.SUCCESS;
      },
      args_get(ptrs, buf) {
        for (const a of argv) {
          view().setUint32(ptrs, buf, true); ptrs += 4;
          bytes().set(a, buf); buf += a.length;
        }
        return E.SUCCESS;
      },
      environ_sizes_get(n, size) { view().setUint32(n, 0, true); view().setUint32(size, 0, true); return E.SUCCESS; },
      environ_get() { return E.SUCCESS; },
      fd_prestat_get(fd, ptr) {
        if (fd !== 3) return E.BADF;
        view().setUint8(ptr, 0); view().setUint32(ptr + 4, 1, true);
        return E.SUCCESS;
      },
      fd_prestat_dir_name(fd, ptr) { if (fd !== 3) return E.BADF; bytes()[ptr] = 0x2f; return E.SUCCESS; },
      fd_fdstat_get(fd, ptr) {
        const type = fd <= 2 ? FT.CHAR : fds.get(fd)?.dir ? FT.DIR : fds.has(fd) ? FT.FILE : 0;
        if (!type) return E.BADF;
        const v = view();
        v.setUint8(ptr, type); v.setUint16(ptr + 2, 0, true);
        v.setBigUint64(ptr + 8, ALL_RIGHTS, true); v.setBigUint64(ptr + 16, ALL_RIGHTS, true);
        return E.SUCCESS;
      },
      fd_fdstat_set_flags() { return E.SUCCESS; },
      path_open(dirfd, dirflags, path, pathLen, oflags, rightsBase, rightsInh, fdflags, fdOut) {
        if (!fds.get(dirfd)?.dir) return E.BADF;
        const n = name(path, pathLen);
        if (oflags & O.DIRECTORY) return n === "" ? (view().setUint32(fdOut, 3, true), E.SUCCESS) : E.NOTDIR;
        let f = fsys.get(n);
        if (f && (oflags & O.EXCL) && (oflags & O.CREAT)) return E.EXIST;
        if (!f) {
          if (!(oflags & O.CREAT)) return E.NOENT;
          f = { data: new Uint8Array(0), size: 0 };
          fsys.set(n, f);
        }
        if (oflags & O.TRUNC) { f.size = 0; f.dirty = true; }
        const fd = nextFd++;
        fds.set(fd, { file: f, pos: 0, append: !!(fdflags & 1) });
        view().setUint32(fdOut, fd, true);
        return E.SUCCESS;
      },
      fd_read(fd, iov, n, nread) {
        const o = fds.get(fd);
        if (!o || !o.file) { if (fd === 0) { view().setUint32(nread, 0, true); return E.SUCCESS; } return E.BADF; }
        let total = 0;
        for (const [p, len] of iovs(iov, n)) {
          const k = Math.max(0, Math.min(len, o.file.size - o.pos));
          bytes().set(o.file.data.subarray(o.pos, o.pos + k), p);
          o.pos += k; total += k;
          if (k < len) break;
        }
        view().setUint32(nread, total, true);
        return E.SUCCESS;
      },
      fd_pread(fd, iov, n, offset, nread) {           // (wasi-libc's emulated mmap reads this way)
        const o = fds.get(fd);
        if (!o || !o.file) return E.BADF;
        let pos = Number(offset), total = 0;
        for (const [p, len] of iovs(iov, n)) {
          const k = Math.max(0, Math.min(len, o.file.size - pos));
          bytes().set(o.file.data.subarray(pos, pos + k), p);
          pos += k; total += k;
          if (k < len) break;
        }
        view().setUint32(nread, total, true);
        return E.SUCCESS;
      },
      fd_filestat_get(fd, ptr) {
        const o = fds.get(fd);
        const type = fd <= 2 ? FT.CHAR : o?.dir ? FT.DIR : o?.file ? FT.FILE : 0;
        if (!type) return E.BADF;
        bytes().fill(0, ptr, ptr + 64);
        const v = view();
        v.setUint8(ptr + 16, type);
        v.setBigUint64(ptr + 24, 1n, true);
        v.setBigUint64(ptr + 32, BigInt(o?.file ? o.file.size : 0), true);
        return E.SUCCESS;
      },
      fd_write(fd, iov, n, nwritten) {
        let total = 0;
        if (fd === 1 || fd === 2) {
          for (const [p, len] of iovs(iov, n)) { emit(fd, bytes().slice(p, p + len)); total += len; }
        } else {
          const o = fds.get(fd);
          if (!o || !o.file) return E.BADF;
          if (o.append) o.pos = o.file.size;
          for (const [p, len] of iovs(iov, n)) {
            grow(o.file, o.pos + len);
            o.file.data.set(bytes().subarray(p, p + len), o.pos);
            o.pos += len; total += len;
            if (o.pos > o.file.size) o.file.size = o.pos;
            o.file.dirty = true;
          }
        }
        view().setUint32(nwritten, total, true);
        return E.SUCCESS;
      },
      fd_seek(fd, offset, whence, newOffset) {
        const o = fds.get(fd);
        if (!o || !o.file) return E.BADF;
        const base = whence === 0 ? 0 : whence === 1 ? o.pos : o.file.size;
        const pos = base + Number(offset);
        if (pos < 0) return E.INVAL;
        o.pos = pos;
        view().setBigUint64(newOffset, BigInt(pos), true);
        return E.SUCCESS;
      },
      fd_tell(fd, ptr) {
        const o = fds.get(fd);
        if (!o || !o.file) return E.BADF;
        view().setBigUint64(ptr, BigInt(o.pos), true);
        return E.SUCCESS;
      },
      fd_filestat_set_size(fd, size) {               // (ftruncate)
        const o = fds.get(fd);
        if (!o || !o.file) return E.BADF;
        const n = Number(size);
        grow(o.file, n);
        if (n > o.file.size) o.file.data.fill(0, o.file.size, n);
        o.file.size = n;
        o.file.dirty = true;
        return E.SUCCESS;
      },
      fd_sync() { return E.SUCCESS; },
      fd_datasync() { return E.SUCCESS; },
      clock_time_get(id, precision, ptr) {           // (libsndfile seeds an Ogg stream's serial number)
        view().setBigUint64(ptr, BigInt(Date.now()) * 1000000n, true);
        return E.SUCCESS;
      },
      fd_close(fd) { if (!fds.delete(fd) && fd > 2) return E.BADF; return E.SUCCESS; },
      proc_exit(code) { throw new Exit(code); },
    };
    const imports = { wasi_snapshot_preview1: new Proxy(wasi, {
      get: (t, k) => t[k] || (() => E.NOSYS),
    }) };

    const inst = new WebAssembly.Instance(module, imports);
    mem = inst.exports.memory;
    let code = 0;
    try { inst.exports._start(); } catch (e) { if (e instanceof Exit) code = e.code; else throw e; }
    for (const fd of [1, 2]) if (lines[fd]) sink[fd](lines[fd]);
    const out = {};
    for (const [n, f] of fsys) if (!(n in files) || f.dirty) out[n] = f.data.slice(0, f.size);
    return { code, files: out };
  }

  root.runWasi = runWasi;
})(typeof self !== "undefined" ? self : globalThis);
