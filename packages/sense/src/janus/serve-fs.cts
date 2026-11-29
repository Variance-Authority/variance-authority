// compass: variance-authority.reach
/**
 * The `fs` half of a `variance janus` run, preloaded into every process the
 * command starts through `NODE_OPTIONS=--require`, before any runner code.
 *
 * The manifest lies over the disk as an overlay: a served file reads its base
 * text, a served file the checkout deleted also exists, stats, resolves and is
 * listed in its folder, and opens at a copy of its base text; a hidden file
 * is absent from all of these and cannot be opened. A recursive listing is the disk's. Every other call is the
 * disk's, and nothing is written.
 *
 * The patch is on the `fs` module object, so it covers every caller that looks
 * a function up on `fs` when it calls it: Node's CommonJS loader reading
 * source, graceful-fs (which copies `fs` when it loads, after this), and every
 * ESM importer of `node:fs` once `syncBuiltinESMExports` has run. A reader that
 * captured a function before this ran, or reads below `fs`, escapes it; the
 * module loader is one, and `serve-modules.mts` serves it.
 */

// TODO: Rstest compiles test files through Rspack, which reads them below Node, so neither preload serves them and every run under it fails as unread.

import fs = require('node:fs');
import path = require('node:path');
import url = require('node:url');
import mod = require('node:module');
import served = require('./served.cjs');

// The patch replaces `fs` functions with ones that take the same arguments, so it handles them untyped.
type Untyped = ((this: unknown, ...args: any[]) => any) & { native?: Untyped };
type Callback = (error: NodeJS.ErrnoException | null, value?: unknown) => void;
const writable = fs as unknown as Record<string, Untyped>;
const writablePromises = fs.promises as unknown as Record<string, Untyped>;

/** The absolute path a caller names, or undefined for a descriptor. */
const pathOf = (target: unknown): string | undefined => {
  if (typeof target === 'number' || target === undefined || target === null) return undefined;
  const text = target instanceof URL ? url.fileURLToPath(target) : Buffer.isBuffer(target) ? target.toString() : String(target);
  return path.resolve(text.startsWith('file:') ? url.fileURLToPath(text) : text);
};

/** The served or hidden file a caller names, or undefined for one the disk answers. */
const servedAt = (target: unknown): string | undefined => {
  const key = pathOf(target);
  return key !== undefined && Object.hasOwn(served.files, key) ? key : undefined;
};

const hidden = (key: string): boolean => served.files[key] === null;

/** The error Node throws for a missing file, for a lookup of a hidden one, which is noted as its proof. */
const absent = (key: string, syscall: string): NodeJS.ErrnoException => {
  served.read(key);
  return Object.assign(new Error(`ENOENT: no such file or directory, ${syscall} '${key}'`), { errno: -2, code: 'ENOENT', syscall, path: key });
};

/** The base text of a served file, noted as read, in the encoding the caller asked for. */
const contentAs = (key: string, options: unknown): string | Buffer => {
  const text = served.files[key];
  if (text === null || text === undefined) throw absent(key, 'open');
  served.read(key);
  const encoding = typeof options === 'string' ? options : (options as { encoding?: BufferEncoding } | undefined)?.encoding;
  const bytes = Buffer.from(text, 'utf8');
  return encoding ? bytes.toString(encoding as BufferEncoding) : bytes;
};

/** When this process started serving: the one time a deleted file's stats give, so a cache keyed on it sees no change. */
const now = new Date();

/** A regular file's stats for a served file the disk lacks, its size the base text's. */
const statsOf = (key: string): fs.Stats => {
  const ms = now.getTime();
  return Object.assign(Object.create(fs.Stats.prototype) as fs.Stats, {
    dev: 0, ino: 0, mode: fs.constants.S_IFREG | 0o644, nlink: 1, uid: 0, gid: 0, rdev: 0, blksize: 4096, blocks: 0,
    size: Buffer.byteLength(served.files[key]!), atimeMs: ms, mtimeMs: ms, ctimeMs: ms, birthtimeMs: ms, atime: now, mtime: now, ctime: now, birthtime: now,
  });
};

/** The overlay's answer to a call, `{ value }`, or undefined to leave the call to the disk; a lookup of a hidden file throws. */
type Answer = (target: unknown, options: unknown, disk: () => unknown) => { value: unknown } | undefined;

/** Answer a hidden file as missing and a deleted one with `value`; leave every other file to the disk. */
const lookup = (syscall: string, value: (key: string) => unknown): Answer => (target, options) => {
  const key = servedAt(target);
  if (key === undefined) return undefined;
  if (!hidden(key)) return served.deleted.has(key) ? { value: value(key) } : undefined;
  if ((options as { throwIfNoEntry?: boolean } | undefined)?.throwIfNoEntry === false) return { value: (served.read(key), undefined) };
  throw absent(key, syscall);
};

/** A folder's listing without its hidden files and with the served files the checkout deleted from it. */
const listing: Answer = (target, options, disk) => {
  const folder = pathOf(target);
  const here = Object.keys(served.files).filter((file) => path.dirname(file) === folder && (hidden(file) || served.deleted.has(file)));
  if (here.length === 0 || (options as { recursive?: boolean } | undefined)?.recursive === true) return undefined;
  const typed = (options as { withFileTypes?: boolean } | undefined)?.withFileTypes === true;
  const names = new Set(here.map((file) => path.basename(file)));
  const kept = (disk() as (string | fs.Dirent)[]).filter((entry) => !names.has(typeof entry === 'string' ? entry : entry.name));
  const Dirent = fs.Dirent as unknown as new (name: string, type: number, folder: string) => fs.Dirent;
  const added = here.filter((file) => !hidden(file)).map((file) => (typed ? new Dirent(path.basename(file), (fs.constants as unknown as { UV_DIRENT_FILE: number }).UV_DIRENT_FILE, folder!) : path.basename(file)));
  return { value: [...kept, ...added] };
};

const sync = (disk: Untyped, answer: Answer): Untyped => function (this: unknown, target, options) {
  const found = answer(target, options, () => disk.apply(this, arguments as never));
  return found === undefined ? disk.apply(this, arguments as never) : found.value;
};
const callback = (disk: Untyped, diskSync: Untyped, answer: Answer): Untyped => function (this: unknown, target, ...rest) {
  const done = rest.at(-1) as Callback;
  const options = typeof rest[0] === 'function' ? undefined : rest[0];
  let found: { value: unknown } | undefined;
  try {
    found = answer(target, options, () => diskSync.call(this, target, options));
  } catch (error) {
    process.nextTick(() => done(error as NodeJS.ErrnoException));
    return;
  }
  if (found === undefined) return disk.apply(this, [target, ...rest] as never);
  process.nextTick(() => done(null, found.value));
};
const promised = (disk: Untyped, diskSync: Untyped, answer: Answer): Untyped => async function (this: unknown, target, options) {
  const found = answer(target, options, () => diskSync.call(this, target, options));
  return found === undefined ? disk.apply(this, arguments as never) : found.value;
};

const answers: Record<string, Answer> = {
  stat: lookup('stat', statsOf),
  lstat: lookup('lstat', statsOf),
  access: lookup('access', () => undefined),
  // A hidden path is left to the disk: Node's resolvers call `realpathSync` on what they found below `fs`, and the resolve hook answers it as not found.
  realpath: (target) => {
    const key = servedAt(target);
    return key !== undefined && served.deleted.has(key) ? { value: key } : undefined;
  },
  readdir: listing,
};
for (const [name, answer] of Object.entries(answers)) {
  const [diskSync, disk, diskPromise] = [writable[`${name}Sync`]!, writable[name]!, writablePromises[name]!];
  writable[`${name}Sync`] = sync(diskSync, answer);
  writable[name] = callback(disk, diskSync, answer);
  writablePromises[name] = promised(diskPromise, diskSync, answer);
  if (diskSync.native) writable[`${name}Sync`]!.native = sync(diskSync.native, answer);
  if (disk.native) writable[name]!.native = callback(disk.native, diskSync.native ?? diskSync, answer);
}

// `open` is how a descriptor read or a stream reaches a file: a hidden one fails it, and a served one opens at a copy of
// its base text, so it reads as `readFile` does. Every other file is the disk's.
const opened = (target: unknown): unknown => {
  const key = servedAt(target);
  if (key === undefined) return target;
  if (hidden(key)) throw absent(key, 'open');
  return served.copyOf(key);
};
const disk = { openSync: writable.openSync!, open: writable.open!, promises: writablePromises.open! };
writable.openSync = function openSync(target, ...rest) {
  return disk.openSync.call(this, opened(target), ...rest);
};
writable.open = function open(target, ...rest) {
  let path: unknown;
  try {
    path = opened(target);
  } catch (error) {
    const done = rest.at(-1) as Callback;
    process.nextTick(() => done(error as NodeJS.ErrnoException));
    return;
  }
  return disk.open.call(this, path, ...rest);
};
writablePromises.open = async function open(target, ...rest) {
  return disk.promises.call(this, opened(target), ...rest);
};

const diskExists = writable.existsSync!;
writable.existsSync = function existsSync(target) {
  const key = servedAt(target);
  if (key === undefined) return diskExists.apply(this, arguments as never);
  if (hidden(key)) return (served.read(key), false);
  return served.deleted.has(key) || diskExists.apply(this, arguments as never);
};

const real = { readFileSync: writable.readFileSync!, readFile: writable.readFile!, promises: writablePromises.readFile! };

writable.readFileSync = function readFileSync(target, options) {
  const key = servedAt(target);
  return key === undefined ? real.readFileSync.apply(this, arguments as never) : contentAs(key, options);
};
writable.readFile = function readFile(target, options, callback) {
  const key = servedAt(target);
  if (key === undefined) return real.readFile.apply(this, arguments as never);
  const done = (typeof options === 'function' ? options : callback) as Callback;
  process.nextTick(() => {
    let content: string | Buffer;
    try {
      content = contentAs(key, options);
    } catch (error) {
      done(error as NodeJS.ErrnoException);
      return;
    }
    done(null, content);
  });
};
writablePromises.readFile = async function readFile(target, options) {
  const key = servedAt(target);
  return key === undefined ? real.promises.apply(this, arguments as never) : contentAs(key, options);
};

mod.syncBuiltinESMExports();
