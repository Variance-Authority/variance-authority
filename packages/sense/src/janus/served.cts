// compass: variance-authority.reach
/**
 * What a `variance janus` run serves, shared by its two preloads: the manifest
 * `VARIANCE_JANUS_MANIFEST` names, and the note of each served file this
 * process read.
 *
 * The manifest is `{ files: { "<absolute path>": "<content>" | null }, deleted:
 * ["<absolute path>"] }`: the base text this run reads in place of the disk's,
 * served whether the checkout holds the file or deleted it, or `null` for a file
 * the checkout added, hidden as absent; and the served files the checkout
 * deleted, as the command found them.
 *
 * A read is noted under `VARIANCE_JANUS_READS`, as is a lookup that found a
 * hidden file absent: one file per process and thread, appended at the first
 * read of each path rather than at exit, since a runner often ends its test
 * processes. The command reads the notes back to prove what the run was served.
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

/** The base text of each served file, or `null` for a hidden one, keyed by its absolute path. */
const files: Readonly<Record<string, string | null>> = parsed.files;

/** Each served file the checkout deleted. */
const deleted: ReadonlySet<string> = new Set(parsed.deleted);

const noted = new Set<string>();

/** Note that this process read the served content of `file`, or looked up hidden `file` and found it absent. */
function read(file: string): void {
  if (notes === undefined || noted.has(file)) return;
  noted.add(file);
  fs.appendFileSync(path.join(notes, `${process.pid}-${workers.threadId}`), `${file}\n`);
}

export = { files, deleted, read };
