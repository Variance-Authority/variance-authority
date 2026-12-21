// compass: variance-authority.reach
/**
 * The text a record's rows of each file were cut from, by its digest and its
 * git blob name: the text the record's lines of that file are numbered in. A
 * review asks whether the file ran as the tree holds it, and a count asks
 * which edits lie between the rows and the checkout; both ask here.
 */

import { askCoverageFile } from '@variance-authority/sense/coverage-count';
import { casesCutApart } from '@variance-authority/sense/cases';
import { findModules, type ExecutionIndex } from '@variance-authority/sense/execution';
import { NO_BLOB } from '@variance-authority/sense/record';

/**
 * The text a file's rows were cut from: its digest, and the git blob name of
 * the same text where the record keeps one, which the source index names a
 * file on disk by. Or why it is not known.
 */
export type RowsCut = { readonly digest: string; readonly blob?: string } | { readonly unknown: string };

/**
 * Per file of `files`, the text the rows of the record at `coverageFile` were
 * cut from. A file the record holds no row of is absent. A file is not known
 * when `index`, the case index read from the record, cut its cases at other
 * text than its rows ({@link casesCutApart}), or when its rows were cut from
 * more than one text. Throws when the record does not read.
 */
export function rowsCut(coverageFile: string, files: Iterable<string>, index: ExecutionIndex): ReadonlyMap<string, RowsCut> {
  const asked = new Set(files);
  if (asked.size === 0) return new Map();
  const apart = casesCutApart(coverageFile, index.modules.filter((module) => asked.has(module.file)));
  return askCoverageFile(coverageFile, (coverage) => {
    const texts = new Map<string, RowsCut>();
    for (const file of asked) {
      const rows = findModules(coverage, file);
      const held = new Set(rows.map((row) => coverage.string(coverage.moduleSource.at(row))));
      if (held.size === 0) continue;
      if (apart.has(file)) texts.set(file, { unknown: `the record's case index of ${file} was cut from another text than its rows` });
      else if (held.size > 1) texts.set(file, { unknown: `the record holds rows of ${file} from more than one text` });
      else {
        // One text has one blob name, so any row that keeps it names the text.
        const blob = rows.map((row) => coverage.moduleBlob?.at(row)).find((id) => id !== undefined && id !== NO_BLOB);
        texts.set(file, { digest: [...held][0]!, ...(blob === undefined ? {} : { blob: coverage.string(blob) }) });
      }
    }
    return texts;
  });
}

/**
 * Per file of `files`, the git blob name of every text the record's rows of it
 * were cut from, however many there are: a layered record holds a file's rows
 * from each run that loaded it. A file whose rows keep no blob name is absent.
 * Throws when the record does not read.
 */
export function rowBlobs(coverageFile: string, files: Iterable<string>): ReadonlyMap<string, ReadonlySet<string>> {
  const asked = new Set(files);
  if (asked.size === 0) return new Map();
  return askCoverageFile(coverageFile, (coverage) => {
    const blobs = new Map<string, ReadonlySet<string>>();
    for (const file of asked) {
      const held = new Set(findModules(coverage, file).map((row) => coverage.moduleBlob?.at(row)).filter((id) => id !== undefined && id !== NO_BLOB).map((id) => coverage.string(id!)));
      if (held.size > 0) blobs.set(file, held);
    }
    return blobs;
  });
}
