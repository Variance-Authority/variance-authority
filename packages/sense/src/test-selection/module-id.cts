/**
 * How a module id reads: the repository-relative path, `@`, then the digest of
 * the text its probes were placed on. The digest is `~`-prefixed where the
 * module was marked as loaded rather than probed, and `=`-prefixed where the
 * module is the file's text as a string and holds none of its code. A digest
 * has no `@` in it, so the last one is the separator.
 *
 * CommonJS for the reason `journal-format.cts` is: Jest's setup file reads ids
 * from inside the sandbox, untransformed.
 */

import type { ModuleId } from '../instrument/index.js';

/** The path, the mark and the digest an id names. */
const ID = /^(.+)@([~=]?)([0-9a-f]+)$/;

/** The repository-relative path an id names, or the whole id when it names no digest. */
function pathOf(id: ModuleId): string {
  return ID.exec(id)?.[1] ?? id;
}

/** Mark an already identified module as an opaque input, preserving the text it actually loaded. */
function marked(id: ModuleId): ModuleId {
  return id.replace(/@(?=[0-9a-f]+$)/u, '@~') as ModuleId;
}

/** Whether an id names a module marked as loaded, which no probe was placed in. */
function isMarked(id: ModuleId): boolean {
  return ID.exec(id)?.[2] === '~';
}

/** Whether an id names a module that is its file's text as a string: a test that loaded it depends on that text and ran none of the file. */
function isText(id: ModuleId): boolean {
  return ID.exec(id)?.[2] === '=';
}

export = { ID, pathOf, marked, isMarked, isText };
