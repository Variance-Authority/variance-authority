// compass: variance-authority.reach
/**
 * What a `variance janus` run serves, shared by its two preloads: the manifest
 * `VARIANCE_JANUS_MANIFEST` names, and the note of each served file this
 * process read, which the command reads back to prove what the run was served.
 *
 * CommonJS, so `serve-fs.cts`, preloaded with `--require`, and
 * `serve-modules.mts`, preloaded with `--import`, share this one instance.
 */

import fs = require('node:fs');
import path = require('node:path');
import workers = require('node:worker_threads');

const manifest = process.env.VARIANCE_JANUS_MANIFEST;
const notes = process.env.VARIANCE_JANUS_READS;

const parsed = manifest === undefined ? { files: {}, deleted: [] } : (JSON.parse(fs.readFileSync(manifest, 'utf8')) as { files: Record<string, string | null>; deleted: string[] });

/** The base text of each served file, whether the checkout holds it or deleted it, or `null` for one it added, keyed by absolute path. */
const files: Readonly<Record<string, string | null>> = parsed.files;

/** Each served file the checkout deleted, as the command found them. */
const deleted: ReadonlySet<string> = new Set(parsed.deleted);

const noted = new Set<string>();

/**
 * Note that this process read the served content of `file`, or looked up hidden `file` and found it absent: appended
 * under `VARIANCE_JANUS_READS`, one file per process and thread, at the first read rather than at exit, since a runner
 * often ends its test processes.
 */
function read(file: string): void {
  if (notes === undefined || noted.has(file)) return;
  noted.add(file);
  fs.appendFileSync(path.join(notes, `${process.pid}-${workers.threadId}`), `${file}\n`);
}

const copies = new Map<string, string>();

/**
 * A file holding the base text of served `file`, for a caller that opens it: written once per process, beside the notes
 * in the run's scratch folder, which the command removes, so the checkout is never written. An open is not noted as a
 * read: Rstest opens a test file it compiles from the disk through Rspack, so an open proves nothing about what ran.
 */
function copyOf(file: string): string {
  let copy = copies.get(file);
  if (copy === undefined) {
    const folder = fs.mkdtempSync(path.join(notes === undefined ? require('node:os').tmpdir() : path.dirname(notes), 'opened-'));
    copy = path.join(folder, path.basename(file));
    fs.writeFileSync(copy, files[file]!);
    copies.set(file, copy);
  }
  return copy;
}

/** Throw for `file` when the checkout added it: the base holds no such file, so only a lookup below Node found it, and the run must not build the head's text. */
function refuseAdded(file: string): void {
  if (files[file] === null) throw new Error(`variance janus: \`${path.relative(process.cwd(), file)}\` is a file the checkout added, which the base does not hold, and the build found it below Node, where it cannot be hidden`);
}

/**
 * What a build that reads source below Node, as Rspack and Rolldown do, asks of this run through the recording's own
 * loader or plugin, the one place its text reaches JavaScript: `text` hands over the served text of a file and notes it
 * as read, since the build compiles what it is handed; `peek` gives it to a reader that only compares, unnoted, so a
 * comparison never stands as proof that the run compiled it; `found` is told of every module the build resolved, of
 * any kind, and refuses one the checkout added. `text` and `peek` are undefined for a file this run serves no text
 * for, and `text` refuses an added file as `found` does.
 */
const handover = {
  text: (file: string): string | undefined => {
    refuseAdded(file);
    return typeof files[file] === 'string' ? (read(file), files[file]) : undefined;
  },
  peek: (file: string): string | undefined => (typeof files[file] === 'string' ? files[file] : undefined),
  found: refuseAdded,
};
// Once per realm: a second copy of this preload, as from a second install, finds the first one's in place.
const key = Symbol.for('variance-authority.janus.served');
if (!Object.hasOwn(globalThis, key)) Object.defineProperty(globalThis, key, { value: handover });

export = { files, deleted, read, copyOf };
