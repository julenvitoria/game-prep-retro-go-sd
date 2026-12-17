/* Where a big file is kept while it is made: on the device's own disk, in the folder a browser
 * gives each site for itself (the "origin private file system": nothing is asked, nobody else
 * sees it), or in memory where there is none. A disc unpacked and the .chd made of it are
 * hundreds of MB each, which a phone's browser does not have in memory.
 *
 * In the page:
 *   kept(make)        -> the Blob that make(place) gives: make has a worker write it there, place
 *                        being {folder, name}, or null (in memory)
 *   forget()          the files made so far are no longer wanted
 *   sweep()           what pages that are gone left behind
 * In a worker (only there can a file be written straight to the disk):
 *   openStore(place)  -> a Store: .write(bytes...), one after another; .end(head) -> all as a Blob
 */

// ---------------------------------------------------------------------------- in the page

// Each page has a folder of its own, and a lock with the folder's name for as long as it is
// open: a folder whose lock is free is nobody's.
const OURS = /^gwx-/;
let room = null, made = 0, names = [], unread = false;

async function makeRoom() {
  const root = await navigator.storage.getDirectory(), name = `gwx-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  await new Promise((ok, fail) => navigator.locks.request(name, () => { ok(); return new Promise(() => {}); }).catch(fail));
  const folder = await root.getDirectoryHandle(name, { create: true });
  addEventListener("pagehide", (e) => { if (!e.persisted) root.removeEntry(name, { recursive: true }).catch(() => {}); });
  return { name, folder };
}

async function place() {
  if (unread) return null;
  room = room || makeRoom().catch(() => null);
  const r = await room, name = `${++made}`;
  if (!r) return null;
  names.push(name);
  return { folder: r.name, name };
}

export async function kept(make) {
  const where = await place(), all = await make(where);
  if (!where) return all;
  try {
    for (const some of [all.slice(0, 1), all.slice(-1)]) await some.arrayBuffer();
    return all;
  } catch {                                         // (written, but this browser does not give it back)
    unread = true;
    return make(null);
  }
}

export async function forget() {
  const gone = names;
  names = [];
  const r = gone.length && await room;
  if (!r) return;
  // (a worker that has just been stopped may take a moment to let its file go)
  for (const wait of [0, 500, 3000]) {
    await new Promise((ok) => setTimeout(ok, wait));
    const left = await Promise.all(gone.map((n) => r.folder.removeEntry(n).then(() => false, (e) => e.name !== "NotFoundError")));
    if (!left.includes(true)) return;
  }
}

export async function sweep() {
  try {
    const root = await navigator.storage.getDirectory(), found = [];
    for await (const name of root.keys()) if (OURS.test(name)) found.push(name);
    for (const name of found) {
      await navigator.locks.request(name, { ifAvailable: true }, (lock) => (lock ? root.removeEntry(name, { recursive: true }) : null)).catch(() => {});
    }
  } catch { /* (no such folder in this browser) */ }
}

// ---------------------------------------------------------------------------- in a worker

export class Store {
  constructor(entry = null, handle = null) {
    this.entry = entry;
    this.handle = handle;
    this.size = 0;
    this.onDisk = 0;
    this.parts = [];                                // (those in memory, after the ones on the disk)
  }

  write(...pieces) {
    if (this.handle) {
      try {
        let at = this.onDisk;
        for (const p of pieces) {
          if (this.handle.write(p, { at }) !== p.length) throw new Error("the disk is full");
          at += p.length;
        }
        this.size = this.onDisk = at;
        return;
      } catch {                                     // the rest, in memory
        this.handle.close();
        this.handle = null;
      }
    }
    const part = new Blob(pieces);
    this.parts.push(part);
    this.size += part.size;
  }

  // head: bytes that take the place of the first ones written
  async end(head = null) {
    if (this.handle) {
      if (head) this.handle.write(head, { at: 0 });
      await this.handle.flush();
      await this.handle.close();
      return new Blob([await this.entry.getFile()], { type: "application/octet-stream" });
    }
    const disk = this.onDisk ? [(await this.entry.getFile()).slice(0, this.onDisk)] : [], all = new Blob([...disk, ...this.parts]);
    return new Blob(head ? [head, all.slice(head.length)] : [all], { type: "application/octet-stream" });
  }
}

export async function openStore(place) {
  try {
    const root = await navigator.storage.getDirectory(), folder = await root.getDirectoryHandle(place.folder);
    const entry = await folder.getFileHandle(place.name, { create: true });
    return new Store(entry, await entry.createSyncAccessHandle());
  } catch {
    return new Store();
  }
}
